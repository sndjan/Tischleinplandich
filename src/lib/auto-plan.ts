import type { MealType, PlannedMeal, Recipe } from "@/types/database";
import { parseRecipeBalance, type BalanceGroup } from "@/lib/balance";
import { parseRecipeDetails } from "@/lib/recipe-details";
import { parsePrepMinutes } from "@/lib/prep-time";
import { MEAL_TYPE_LABELS } from "@/lib/meal-labels";

// "Woche vorschlagen": fills the open meals of a week from the recipes at hand
// with fixed rules, no AI. Every recipe gets points for every open slot and the
// best one wins; a little randomness makes "Neu mischen" come up with something else.

export const AUTO_PLAN_MEALS = ["breakfast", "lunch", "dinner", "snack"] as const satisfies readonly MealType[];
export type AutoPlanMeal = (typeof AUTO_PLAN_MEALS)[number];

// What counts most when several recipes would do.
export const AUTO_PLAN_FOCUSES = ["variety", "goals", "shopping"] as const;
export type AutoPlanFocus = (typeof AUTO_PLAN_FOCUSES)[number];

export type AutoPlanSettings = {
  focus: AutoPlanFocus;
  meals: AutoPlanMeal[];
  // Monday=0..Sunday=6.
  days: number[];
  // Longest cooking time from Monday to Friday; null for no limit.
  maxMinutes: number | null;
  // Plan a dinner again for the next day's lunch.
  leftovers: boolean;
  // Fill gaps with public recipes from "Entdecken".
  discover: boolean;
};

export const DEFAULT_AUTO_PLAN_SETTINGS: AutoPlanSettings = {
  focus: "variety",
  meals: ["lunch", "dinner"],
  days: [0, 1, 2, 3, 4, 5, 6],
  maxMinutes: 30,
  leftovers: true,
  discover: true,
};

export const MAX_MINUTES_OPTIONS = [20, 30, 45, null] as const;
const MAX_LEFTOVER_LUNCHES = 3;
// A small recipe collection may repeat a dish, but not more often than this.
const MAX_TIMES_COOKED = 2;

/** Stored settings, validated; anything unusable falls back to the default. */
export function parseAutoPlanSettings(value: unknown): AutoPlanSettings {
  const stored = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof AutoPlanSettings, unknown>>;
  const meals = Array.isArray(stored.meals) ? AUTO_PLAN_MEALS.filter((meal) => (stored.meals as unknown[]).includes(meal)) : [];
  const days = Array.isArray(stored.days)
    ? DEFAULT_AUTO_PLAN_SETTINGS.days.filter((day) => (stored.days as unknown[]).includes(day))
    : [];
  return {
    focus: AUTO_PLAN_FOCUSES.find((focus) => focus === stored.focus) ?? DEFAULT_AUTO_PLAN_SETTINGS.focus,
    meals: meals.length > 0 ? meals : DEFAULT_AUTO_PLAN_SETTINGS.meals,
    days: days.length > 0 ? days : DEFAULT_AUTO_PLAN_SETTINGS.days,
    maxMinutes: (MAX_MINUTES_OPTIONS as readonly unknown[]).includes(stored.maxMinutes)
      ? (stored.maxMinutes as number | null)
      : DEFAULT_AUTO_PLAN_SETTINGS.maxMinutes,
    leftovers: typeof stored.leftovers === "boolean" ? stored.leftovers : DEFAULT_AUTO_PLAN_SETTINGS.leftovers,
    discover: typeof stored.discover === "boolean" ? stored.discover : DEFAULT_AUTO_PLAN_SETTINGS.discover,
  };
}

export const AUTO_PLAN_FOCUS_LABELS: Record<AutoPlanFocus, string> = {
  variety: "Abwechslung",
  goals: "Tagesziele",
  shopping: "Kurze Einkaufsliste",
};

const SHORT_DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** The settings in one line, e.g. "Mittag und Abend · werktags bis 30 Min. · Abwechslung". */
export function describeSettings(settings: AutoPlanSettings): string {
  const labels = settings.meals.map((meal) => MEAL_TYPE_LABELS[meal]);
  const meals = labels.length > 1 ? `${labels.slice(0, -1).join(", ")} und ${labels[labels.length - 1]}` : labels[0];
  return [
    meals,
    ...(settings.days.length < 7 ? [settings.days.map((day) => SHORT_DAYS[day]).join(", ")] : []),
    ...(settings.maxMinutes !== null ? [`werktags bis ${settings.maxMinutes} Min.`] : []),
    AUTO_PLAN_FOCUS_LABELS[settings.focus],
  ].join(" · ");
}

type ProteinKind = "meat" | "poultry" | "fish" | "legumes" | "eggs";
type BaseKind = "pasta" | "rice" | "potato" | "bread";

/** What the rules need to know about a recipe. */
export type PlanCandidate = {
  id: string;
  // From "Entdecken": only used where the own recipes run out.
  shared: boolean;
  minutes: number | null;
  meals: AutoPlanMeal[];
  protein: ProteinKind | null;
  base: BaseKind | null;
  rating: number | null;
  // Weeks since it was last planned; null when it never was, undefined when
  // earlier plans could not be loaded.
  weeksAgo: number | null | undefined;
  leftovers: boolean;
  // Perishable ingredients by plain name, so an opened pack gets used up.
  fresh: string[];
  calories: number | null;
  proteinGrams: number | null;
};

const MAIN_MEALS: AutoPlanMeal[] = ["lunch", "dinner"];
const BREAKFAST = /frühstück|breakfast|porridge|haferbrei|\boats\b|müsli|granola/;
const SNACK_TAG = /^(snacks?|dessert|nachtisch|süß|süßes|kuchen|gebäck|backen|shakes?|smoothies?|getränke?|drinks?)$/;
const SNACK_NAME = /\b(muffins?|cookies?|brownies?|mousse|kekse?)\b|shake|smoothie|torte\b/;
// Cakes, except the savoury ones.
const SAVOURY_CAKE = /(pfann|zwiebel|reibe|kartoffel|flamm|gemüse)kuchen/;

/**
 * Which meals a recipe suits: what the AI noted on import, else its tags and
 * name. Without any hint it counts as a main dish.
 */
export function suitableMeals(recipe: Pick<Recipe, "name" | "details">, tags: string[]): AutoPlanMeal[] {
  const noted = parseRecipeDetails(recipe.details)?.meal_types ?? [];
  if (noted.length > 0) return noted;

  const name = recipe.name.toLowerCase();
  const lowerTags = tags.map((tag) => tag.trim().toLowerCase());
  const meals = new Set<AutoPlanMeal>();
  if (BREAKFAST.test(name) || lowerTags.some((tag) => BREAKFAST.test(tag))) meals.add("breakfast");
  if (lowerTags.some((tag) => /mittag|abend|^lunch$|^dinner$|hauptgericht/.test(tag))) MAIN_MEALS.forEach((meal) => meals.add(meal));
  if (
    lowerTags.some((tag) => SNACK_TAG.test(tag)) ||
    SNACK_NAME.test(name) ||
    (name.includes("kuchen") && !SAVOURY_CAKE.test(name))
  ) {
    meals.add("snack");
  }
  return meals.size > 0 ? AUTO_PLAN_MEALS.filter((meal) => meals.has(meal)) : [...MAIN_MEALS];
}

const PROTEIN_GROUPS: [ProteinKind, BalanceGroup[]][] = [
  ["meat", ["red_meat", "processed_meat"]],
  ["poultry", ["poultry"]],
  ["fish", ["fish"]],
  ["legumes", ["legumes"]],
  ["eggs", ["eggs"]],
];
const MIN_PROTEIN_GRAMS = 25;

const BASES: [BaseKind, RegExp][] = [
  ["pasta", /nudel|pasta|spaghetti|penne|fusilli|rigatoni|tagliatelle|lasagne|ravioli|tortellini|ramen/],
  ["potato", /kartoffel|gnocchi|pommes|rösti/],
  ["rice", /reis|risotto|paella/],
  ["bread", /brot|wrap|tortilla|taco|burger|pizza|flammkuchen|sandwich|toast/],
];

// Bought fresh, by food group; for recipes without per-ingredient details.
const FRESH_GROUPS: BalanceGroup[] = ["vegetables", "fruit", "dairy", "fish", "poultry", "red_meat"];
// In almost every dish and rarely bought for just one, so sharing them says nothing.
const ALWAYS_AROUND = /zwiebel|knoblauch|schalotte|zitrone|butter|milch$/;

type PlanRecipe = Pick<
  Recipe,
  "id" | "name" | "prep_time" | "calories" | "protein" | "rating" | "details" | "balance"
>;

export function toPlanCandidate(
  recipe: PlanRecipe,
  tags: string[],
  weeksAgo: number | null | undefined,
  shared = false,
): PlanCandidate {
  const details = parseRecipeDetails(recipe.details);
  const balance = parseRecipeBalance(recipe.balance);
  const grams = (groups: BalanceGroup[]) =>
    (balance?.ingredients ?? []).reduce((sum, item) => (groups.includes(item.group) ? sum + item.grams : sum), 0);
  const name = recipe.name.toLowerCase();
  // The name says best what a dish is; the ingredients help when it doesn't.
  const starches = (balance?.ingredients ?? [])
    .filter((item) => (item.group === "grains" || item.group === "potatoes") && item.grams >= 40)
    .map((item) => item.name.toLowerCase())
    .join(" ");
  const perishable = (details?.ingredients ?? []).filter((item) => item.perishable && !item.pantry && item.base_name);
  const freshNames =
    perishable.length > 0
      ? perishable.map((item) => item.base_name)
      : (balance?.ingredients ?? []).filter((item) => FRESH_GROUPS.includes(item.group)).map((item) => item.name);
  const base = (text: string) => BASES.find(([, pattern]) => pattern.test(text))?.[0];

  return {
    id: recipe.id,
    shared,
    minutes: details?.total_minutes ?? parsePrepMinutes(recipe.prep_time),
    meals: suitableMeals(recipe, tags),
    protein: PROTEIN_GROUPS.find(([, groups]) => grams(groups) >= MIN_PROTEIN_GRAMS)?.[0] ?? null,
    base: base(name) ?? base(starches) ?? null,
    rating: recipe.rating ?? null,
    weeksAgo,
    leftovers: details?.leftovers === true,
    fresh: [...new Set(freshNames.map((item) => item.trim().toLowerCase()))].filter(
      (item) => item && !ALWAYS_AROUND.test(item),
    ),
    calories: recipe.calories ?? null,
    proteinGrams: recipe.protein ?? null,
  };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Weeks between the planned week and the last one each recipe was in. A recipe
 * planned for one of the two weeks after counts like last week's.
 */
export function weeksSincePlanned(
  history: { weekStart: string; recipeIds: string[] }[],
  weekStart: string,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const week of history) {
    const distance = Math.round((Date.parse(weekStart) - Date.parse(week.weekStart)) / WEEK_MS);
    if (!Number.isFinite(distance) || distance === 0 || distance < -2) continue;
    for (const id of week.recipeIds) result.set(id, Math.min(result.get(id) ?? Infinity, Math.max(distance, 1)));
  }
  return result;
}

export type PlanSlot = { day: number; meal: AutoPlanMeal };
export type PlanPick = PlanSlot & {
  // Null: stays empty, by choice or because nothing suits.
  recipeId: string | null;
  // The day whose dinner this lunch finishes.
  leftoverOf: number | null;
  // Recipes already swapped away here, so swapping doesn't go in circles.
  seen: string[];
};

export type PlanContext = {
  candidates: PlanCandidate[];
  settings: AutoPlanSettings;
  // Meals already in the week; they stay and count for variety.
  planned: Pick<PlannedMeal, "day_of_week" | "meal_type" | "recipe_id">[];
  // Per person and day, what the meals already in the week add up to.
  plannedNutrition: { calories: number; protein: number }[];
  // Daily goals per person, null when switched off.
  targets: { calories: number | null; protein: number | null };
};

const sameSlot = (a: PlanSlot, b: PlanSlot) => a.day === b.day && a.meal === b.meal;

// Hour from which a meal of the current day is no longer worth planning.
const MEAL_OVER_HOUR: Record<AutoPlanMeal, number> = { breakfast: 11, lunch: 14, snack: 18, dinner: 21 };

/**
 * The meals to fill: chosen in the settings, still empty and not over yet.
 * `today` is the day index in the shown week, or null when it is a later week.
 */
export function getOpenSlots(
  settings: AutoPlanSettings,
  planned: PlanContext["planned"],
  today: { day: number; hour: number } | null,
): PlanSlot[] {
  return settings.days.flatMap((day) =>
    settings.meals
      .filter(
        (meal) =>
          !planned.some((entry) => entry.day_of_week === day && entry.meal_type === meal) &&
          (!today || day > today.day || (day === today.day && today.hour < MEAL_OVER_HOUR[meal])),
      )
      .map((meal) => ({ day, meal })),
  );
}

type Cooked = PlanSlot & { candidate: PlanCandidate };

function cookedMeals(context: PlanContext, picks: PlanPick[], except: PlanSlot): Cooked[] {
  const byId = new Map(context.candidates.map((candidate) => [candidate.id, candidate]));
  const fromPlan = context.planned.flatMap((entry) => {
    const candidate = entry.recipe_id ? byId.get(entry.recipe_id) : undefined;
    return candidate && entry.meal_type !== "extra"
      ? [{ day: entry.day_of_week, meal: entry.meal_type, candidate }]
      : [];
  });
  const fromPicks = picks.flatMap((pick) => {
    const candidate = pick.recipeId ? byId.get(pick.recipeId) : undefined;
    return candidate && pick.leftoverOf === null && !sameSlot(pick, except)
      ? [{ day: pick.day, meal: pick.meal, candidate }]
      : [];
  });
  return [...fromPlan, ...fromPicks];
}

const isRoutine = (meal: MealType) => meal === "breakfast" || meal === "snack";
// Rough share of the day's calories and protein.
const MEAL_SHARE: Record<AutoPlanMeal, number> = { breakfast: 0.22, lunch: 0.33, dinner: 0.35, snack: 0.1 };

// Points per focus: each week since the last time, missing the calorie goal,
// reaching the protein goal, each shared fresh ingredient, and two similar
// dishes in a row.
const WEIGHTS: Record<AutoPlanFocus, { week: number; calories: number; protein: number; fresh: number; similar: number }> = {
  variety: { week: 6, calories: 8, protein: 6, fresh: 4, similar: 1 },
  goals: { week: 3, calories: 60, protein: 30, fresh: 2, similar: 0.6 },
  shopping: { week: 3, calories: 4, protein: 3, fresh: 16, similar: 0.4 },
};
const MAX_SHARED_FRESH = 4;

const tooSlow = (candidate: PlanCandidate, slot: PlanSlot, settings: AutoPlanSettings) =>
  settings.maxMinutes !== null && slot.day < 5 && candidate.minutes !== null && candidate.minutes > settings.maxMinutes;

/** This meal's part of what is still missing for the day's goal, or null without a goal. */
function mealGoal(slot: PlanSlot, picks: PlanPick[], context: PlanContext, key: "calories" | "protein"): number | null {
  const target = context.targets[key];
  if (!target) return null;
  const others = picks.filter((pick) => pick.day === slot.day && !sameSlot(pick, slot) && pick.recipeId);
  const eaten = others.reduce((sum, pick) => {
    const candidate = context.candidates.find((entry) => entry.id === pick.recipeId);
    return sum + ((key === "calories" ? candidate?.calories : candidate?.proteinGrams) ?? 0);
  }, context.plannedNutrition[slot.day]?.[key] ?? 0);
  const openShare = AUTO_PLAN_MEALS.filter(
    (meal) =>
      meal === slot.meal ||
      (!others.some((pick) => pick.meal === meal) &&
        !context.planned.some((entry) => entry.day_of_week === slot.day && entry.meal_type === meal)),
  ).reduce((sum, meal) => sum + MEAL_SHARE[meal], 0);
  return (Math.max(target - eaten, target * 0.1) * MEAL_SHARE[slot.meal]) / openShare;
}

type Goals = { calories: number | null; protein: number | null };

function scoreCandidate(
  candidate: PlanCandidate,
  slot: PlanSlot,
  cooked: Cooked[],
  goals: Goals,
  // How many of the recipes use each fresh ingredient.
  freshCounts: Map<string, number>,
  settings: AutoPlanSettings,
): number {
  const weights = WEIGHTS[settings.focus];
  // Unrated recipes sit in the middle: neither favourite nor flop.
  let score = (candidate.rating ?? 3) * 4;

  // Better than cooking the same dish twice, worse than any other own recipe.
  if (candidate.shared) score -= 60;

  // Slower dishes only when nothing quick is left; unknown times a little later.
  if (tooSlow(candidate, slot, settings)) score -= 200;
  else if (settings.maxMinutes !== null && slot.day < 5 && candidate.minutes === null) score -= 8;

  if (goals.calories) {
    // Unknown calories count as halfway off.
    const miss = candidate.calories === null ? 0.5 : Math.abs(candidate.calories - goals.calories) / goals.calories;
    score -= Math.min(miss, 1) * weights.calories;
  }
  if (goals.protein && candidate.proteinGrams !== null) {
    score += Math.min(candidate.proteinGrams / goals.protein, 1) * weights.protein;
  }

  if (isRoutine(slot.meal)) {
    // Breakfast and snacks may repeat, only not every single day.
    const dayBefore = cooked.some(
      (entry) => entry.meal === slot.meal && entry.candidate.id === candidate.id && Math.abs(entry.day - slot.day) === 1,
    );
    return score - (dayBefore ? 12 : 0);
  }

  score += Math.min(candidate.weeksAgo ?? 6, 6) * weights.week;
  score -= cooked.filter((entry) => entry.candidate.id === candidate.id).length * 150;

  const mainDishes = cooked.filter((entry) => !isRoutine(entry.meal));
  for (const entry of mainDishes) {
    if (Math.abs(entry.day - slot.day) > 1) continue;
    if (candidate.protein && entry.candidate.protein === candidate.protein) score -= 25 * weights.similar;
    if (candidate.base && entry.candidate.base === candidate.base) score -= 15 * weights.similar;
  }

  const sharedFresh = candidate.fresh.filter((item) =>
    mainDishes.some((entry) => entry.candidate.id !== candidate.id && entry.candidate.fresh.includes(item)),
  ).length;
  score += Math.min(sharedFresh, MAX_SHARED_FRESH) * weights.fresh;
  // The first dishes have nothing to share with yet, so start with ones that can.
  if (settings.focus === "shopping") {
    score += Math.min(candidate.fresh.filter((item) => (freshCounts.get(item) ?? 0) > 1).length, MAX_SHARED_FRESH) * 5;
  }

  const count = (...kinds: ProteinKind[]) =>
    mainDishes.filter((entry) => entry.candidate.protein && kinds.includes(entry.candidate.protein)).length;
  if (candidate.protein === "fish" && count("fish") === 0) score += 8;
  if ((candidate.protein === "meat" || candidate.protein === "poultry") && count("meat", "poultry") >= 2) score -= 25;
  return score;
}

/** Recipes for a slot, best first. Leaves out what doesn't suit the meal or would repeat too much. */
function rankCandidates(slot: PlanSlot, picks: PlanPick[], context: PlanContext, random?: () => number): PlanCandidate[] {
  const cooked = cookedMeals(context, picks, slot);
  const goals = {
    calories: mealGoal(slot, picks, context, "calories"),
    protein: mealGoal(slot, picks, context, "protein"),
  };
  const freshCounts = new Map<string, number>();
  for (const candidate of context.candidates) {
    for (const item of candidate.fresh) freshCounts.set(item, (freshCounts.get(item) ?? 0) + 1);
  }
  return context.candidates
    .filter((candidate) => {
      if (!candidate.meals.includes(slot.meal)) return false;
      if (isRoutine(slot.meal)) return true;
      const times = cooked.filter((entry) => entry.candidate.id === candidate.id);
      return times.length < MAX_TIMES_COOKED && times.every((entry) => Math.abs(entry.day - slot.day) > 1);
    })
    .map((candidate) => ({
      candidate,
      score: scoreCandidate(candidate, slot, cooked, goals, freshCounts, context.settings) + (random ? random() * 16 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ candidate }) => candidate);
}

/** Suggests a recipe for every open slot. */
export function createWeekPlan(slots: PlanSlot[], context: PlanContext, random: () => number = Math.random): PlanPick[] {
  const byId = new Map(context.candidates.map((candidate) => [candidate.id, candidate]));
  const picks: PlanPick[] = [];

  // Dinners first, so lunches can use what is left of them.
  for (const meal of ["dinner", "lunch", "breakfast", "snack"] as const) {
    for (const slot of slots.filter((entry) => entry.meal === meal).sort((a, b) => a.day - b.day)) {
      const dinner = picks.find((pick) => pick.meal === "dinner" && pick.day === slot.day - 1);
      if (
        meal === "lunch" &&
        context.settings.leftovers &&
        dinner?.recipeId &&
        byId.get(dinner.recipeId)?.leftovers &&
        picks.filter((pick) => pick.leftoverOf !== null).length < MAX_LEFTOVER_LUNCHES
      ) {
        picks.push({ ...slot, recipeId: dinner.recipeId, leftoverOf: dinner.day, seen: [] });
        continue;
      }
      const best = rankCandidates(slot, picks, context, random)[0];
      picks.push({ ...slot, recipeId: best?.id ?? null, leftoverOf: null, seen: [] });
    }
  }

  return picks;
}

/** Other recipes for a slot, best first; ones swapped away before come last. */
export function getAlternatives(slot: PlanSlot, picks: PlanPick[], context: PlanContext): string[] {
  const current = picks.find((pick) => sameSlot(pick, slot));
  // Nothing that is already somewhere else in the suggestion, except for breakfast and snacks.
  const taken = new Set(isRoutine(slot.meal) ? [] : picks.map((pick) => pick.recipeId));
  const options = rankCandidates(slot, picks, context)
    .map((candidate) => candidate.id)
    .filter((id) => id !== current?.recipeId && !taken.has(id));
  const seen = (id: string) => current?.seen.includes(id) ?? false;
  return [...options.filter((id) => !seen(id)), ...options.filter(seen)];
}

/** Puts another recipe (or null for nothing) into a slot. Lunches made of its leftovers follow. */
export function replacePick(picks: PlanPick[], slot: PlanSlot, recipeId: string | null, context: PlanContext): PlanPick[] {
  let next = picks.map((pick) => {
    if (!sameSlot(pick, slot)) return pick;
    // Once everything was shown, start over.
    const seen = recipeId && pick.seen.includes(recipeId) ? [] : pick.seen;
    return { ...pick, recipeId, leftoverOf: null, seen: pick.recipeId ? [...seen, pick.recipeId] : seen };
  });

  if (slot.meal !== "dinner") return next;
  const dinner = context.candidates.find((candidate) => candidate.id === recipeId);

  for (const lunch of next.filter((pick) => pick.leftoverOf === slot.day)) {
    const replacement: PlanPick = dinner?.leftovers
      ? { ...lunch, recipeId: dinner.id }
      : {
          ...lunch,
          leftoverOf: null,
          recipeId: getAlternatives(lunch, next, context)[0] ?? null,
        };
    next = next.map((pick) => (sameSlot(pick, lunch) ? replacement : pick));
  }
  return next;
}

const LONG_DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** Short German note on why a recipe was picked, e.g. "25 Min. · vor 6 Wochen". */
export function describePick(pick: PlanPick, picks: PlanPick[], context: PlanContext): string {
  if (pick.leftoverOf !== null) return `Reste vom ${LONG_DAYS[pick.leftoverOf]}`;
  const candidate = context.candidates.find((entry) => entry.id === pick.recipeId);
  if (!candidate) return "";

  const parts = candidate.minutes !== null ? [`${candidate.minutes} Min.`] : [];
  const { focus } = context.settings;
  const hasGoals = context.targets.calories !== null || context.targets.protein !== null;

  if (focus === "goals" && hasGoals && candidate.calories !== null) {
    parts.push(`${Math.round(candidate.calories)} kcal`);
  } else if (!isRoutine(pick.meal) && !candidate.shared) {
    const others = focus === "shopping" ? cookedMeals(context, picks, pick) : [];
    const partner = others.find(
      (entry) =>
        entry.day !== pick.day &&
        entry.candidate.id !== candidate.id &&
        entry.candidate.fresh.some((item) => candidate.fresh.includes(item)),
    );
    const item = partner && candidate.fresh.find((entry) => partner.candidate.fresh.includes(entry));
    if (partner && item) parts.push(`${item.charAt(0).toUpperCase()}${item.slice(1)} auch am ${LONG_DAYS[partner.day]}`);
    else if (candidate.weeksAgo === null) parts.push("noch nie geplant");
    else if (candidate.weeksAgo && candidate.weeksAgo >= 3) parts.push(`vor ${candidate.weeksAgo} Wochen`);
  }
  return parts.join(" · ");
}
