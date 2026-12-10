import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RecipeDraft } from "@/lib/recipe-draft";
import { ingredientLines } from "@/lib/ingredient-lines";
import { parseIngredientLine } from "@/lib/editable-recipe";
import type { FoodRef, IngredientInfo } from "@/lib/recipe-details";
import { hasEnergy, nutritionCoverage, withDatabaseTotals, withFood } from "@/lib/nutrition-foods";
import { blsSearchTerms, dishPenalty } from "@/lib/nutrition-search-terms";
import { anthropic, RECIPE_AI_EFFORT, RECIPE_AI_MODEL } from "@/lib/server/recipe-ai";

// The search function takes at most this many terms per call (migration 032).
const MAX_TERMS = 40;
const CANDIDATES_PER_TERM = 8;
const CANDIDATES_PER_INGREDIENT = 10;

const ChoiceSchema = z.object({
  choices: z.array(z.object({ i: z.number(), code: z.string(), sure: z.boolean() })),
});

const CHOOSE_SYSTEM_PROMPT = `Du ordnest Zutaten eines Rezepts Einträgen des Bundeslebensmittelschlüssels (BLS) zu, damit die App Kalorien genau berechnen kann.

Zu jeder Zutat (i) bekommst du die Zeile aus dem Rezept, die Menge in Gramm, die Schätzung der KI in kcal pro 100 g und Kandidaten aus dem BLS mit code, Name und kcal pro 100 g. Gib für jede Zutat genau eine Wahl zurück.

- Wähle den Eintrag, der dem Lebensmittel im Zustand der Mengenangabe entspricht. Rezeptmengen meinen fast immer das rohe bzw. ungekochte Produkt: Nudeln, Reis, Linsen und Getreide trocken, Fleisch, Fisch und Gemüse roh. Ausnahmen nur, wenn die Zeile es sagt („gekochter Reis“, „Kichererbsen aus der Dose, abgetropft“, „Tomaten aus der Dose“).
- Achte auf Sorte, Fettstufe und Verarbeitung (Vollkorn, Magerquark, Schlagsahne 30 %, Hackfleisch gemischt).
- sure: true, wenn der Eintrag das Lebensmittel trifft; kleine Unterschiede ohne nennenswerten Einfluss auf die Kalorien sind in Ordnung. sure: false, wenn nur ein ähnliches Lebensmittel dabei ist; code ist dann der beste Vorschlag.
- code: "", wenn kein Kandidat sinnvoll passt (z. B. ein Fertigprodukt oder eine Marke, die es nicht gibt).
- Weicht ein Kandidat stark von der KI-Schätzung ab, prüfe den Zustand (roh/gekocht, trocken/eingeweicht) besonders genau.`;

type Candidate = FoodRef & { score: number };

export type NutritionMatchResult = {
  draft: RecipeDraft;
  counted: number;
  fromDatabase: number;
};

const isMissingSearch = (error: { code?: string } | null) =>
  error?.code === "PGRST202" || error?.code === "42883" || error?.code === "42P01" || error?.code === "PGRST205";

const nameOf = (line: string) => parseIngredientLine(line).name.split(",")[0].trim();

/**
 * Looks up a recipe's ingredients in the nutrient database and takes calories and
 * macros from there where a food fits; the rest stays an AI estimate, with the
 * closest food as a suggestion. Null when nothing could be looked up (migration 032
 * missing, no ingredients with an amount in grams, or the lookup failed); the
 * recipe then simply keeps its estimates.
 */
export async function matchDraftNutrition(
  supabase: SupabaseClient,
  draft: RecipeDraft,
  signal?: AbortSignal,
): Promise<NutritionMatchResult | null> {
  const details = draft.details;
  const lines = ingredientLines(draft.ingredients);
  if (!details || details.ingredients.length === 0 || details.ingredients.length !== lines.length) return null;

  const items = details.ingredients
    .map((info, index) => ({ info, index, line: lines[index].line }))
    .filter(({ info }) => hasEnergy(info) && (info.grams ?? 0) > 0);
  if (items.length === 0) return null;

  // One term per ingredient first (its plain name), then the BLS wording for common
  // ingredients, then its name as written. BLS wording is boosted so the raw product
  // stays among the candidates even when dishes with the same word score higher.
  const terms: Array<{ term: string; item: number; boost: number }> = [];
  const addTerm = (term: string, item: number, boost = 0) => {
    const clean = term.trim();
    if (clean.length < 2 || terms.length >= MAX_TERMS) return;
    if (terms.some((entry) => entry.item === item && entry.term.toLowerCase() === clean.toLowerCase())) return;
    terms.push({ term: clean, item, boost });
  };
  items.forEach(({ info, line }, item) => addTerm(info.base_name || nameOf(line), item));
  items.forEach(({ info, line }, item) =>
    [info.base_name, nameOf(line)]
      .flatMap((name) => (name ? blsSearchTerms(name) : []))
      .forEach((term) => addTerm(term, item, 1)),
  );
  items.forEach(({ line }, item) => addTerm(nameOf(line), item));

  try {
    const { data, error } = await supabase.rpc("search_nutrition_foods", {
      terms: terms.map((entry) => entry.term),
      per_term: CANDIDATES_PER_TERM,
    });
    if (error) {
      if (!isMissingSearch(error)) console.error("Nutrition search failed", error);
      return null;
    }

    const rows = (data ?? []) as Array<{
      term_index: number;
      code: string;
      name: string;
      kcal: number;
      protein: number | null;
      fat: number | null;
      carbs: number | null;
      score: number;
    }>;
    if (rows.length === 0) return null;

    const candidates = items.map(() => new Map<string, Candidate>());
    for (const row of rows) {
      const term = terms[row.term_index];
      if (!term) continue;
      const score = row.score + term.boost - dishPenalty(row.code);
      const known = candidates[term.item].get(row.code);
      if (known && known.score >= score) continue;
      candidates[term.item].set(row.code, {
        code: row.code,
        name: row.name,
        kcal: Number(row.kcal),
        protein: row.protein === null ? null : Number(row.protein),
        carbs: row.carbs === null ? null : Number(row.carbs),
        fat: row.fat === null ? null : Number(row.fat),
        score,
      });
    }
    const ranked = candidates.map((map) =>
      [...map.values()].sort((a, b) => b.score - a.score).slice(0, CANDIDATES_PER_INGREDIENT),
    );

    const request = items
      .map(({ info, line }, item) => ({
        i: item,
        zeile: line,
        gramm: info.grams,
        ki_kcal_pro_100g: info.kcal && info.grams ? Math.round((info.kcal / info.grams) * 100) : null,
        kandidaten: ranked[item].map((food) => ({ code: food.code, name: food.name, kcal: food.kcal })),
      }))
      .filter((entry) => entry.kandidaten.length > 0);
    if (request.length === 0) return null;

    const response = await anthropic.messages.parse(
      {
        model: RECIPE_AI_MODEL,
        max_tokens: 4000,
        system: CHOOSE_SYSTEM_PROMPT,
        messages: [{ role: "user", content: `<zutaten>\n${JSON.stringify(request)}\n</zutaten>` }],
        output_config: { effort: RECIPE_AI_EFFORT, format: zodOutputFormat(ChoiceSchema) },
      },
      { signal },
    );
    if (!response.parsed_output) return null;

    const ingredients: IngredientInfo[] = [...details.ingredients];
    for (const choice of response.parsed_output.choices) {
      const item = items[choice.i];
      const food = item ? ranked[choice.i].find((candidate) => candidate.code === choice.code) : undefined;
      if (!item || !food) continue;
      const { score: _score, ...ref } = food;
      ingredients[item.index] = choice.sure
        ? withFood(item.info, ref, item.info.grams ?? 0)
        : { ...item.info, suggestion: ref };
    }

    const matched = withDatabaseTotals({ ...draft, details: { ...details, ingredients } });
    const coverage = nutritionCoverage(ingredients);
    return {
      draft: matched,
      counted: coverage?.counted ?? 0,
      fromDatabase: coverage?.fromDatabase ?? 0,
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error("Nutrition matching failed", error);
    return null;
  }
}
