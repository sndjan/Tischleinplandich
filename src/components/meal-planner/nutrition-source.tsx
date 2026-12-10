"use client";

import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Database, Loader2, Pencil, Search } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  BLS_CITATION,
  BLS_LICENSE_URL,
  formatShare,
  isEstimated,
  isFromDatabase,
  nutritionForGrams,
  parseGrams,
  withFood,
  withOwnValues,
  type NutritionCoverage,
} from "@/lib/nutrition-foods";
import type { FoodRef, IngredientInfo } from "@/lib/recipe-details";
import { manualSearchTerms, rankSearchRows } from "@/lib/nutrition-search-terms";

export const formatKcal = (value: number) => Math.round(value).toLocaleString("de-DE");
const formatGrams = (value: number | null) =>
  value === null ? "–" : `${value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} g`;

/**
 * Small mark after an ingredient's calories: a green check for values from the
 * nutrient database, a "KI" chip for estimates, a pencil for own values.
 */
export function NutritionSourceMark({ info, className }: { info: IngredientInfo; className?: string }) {
  if (isFromDatabase(info)) {
    return (
      <BadgeCheck
        role="img"
        aria-label="Aus der Datenbank"
        className={cn("size-[18px] shrink-0 fill-brand-accent-dark text-white", className)}
      />
    );
  }
  if (info.nutrition_source === "user") {
    return <Pencil role="img" aria-label="Von dir eingetragen" className={cn("size-3.5 shrink-0 text-brand-ink", className)} />;
  }
  if (!isEstimated(info)) return null;
  return <AiChip className={className} />;
}

export function AiChip({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Von der KI geschätzt"
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center rounded-[5px] bg-[#fdf3e1] px-1 text-[10px] font-extrabold leading-none tracking-wide text-[#8a5a00]",
        className,
      )}
    >
      KI
    </span>
  );
}

/**
 * "97 % der Kalorien aus der Datenbank" with a bar: green for the database,
 * amber for estimates.
 */
export function CoverageSummary({ coverage, hint }: { coverage: NutritionCoverage; hint?: string }) {
  const percent = Math.round(coverage.share * 100);
  return (
    <div className="space-y-2 rounded-[14px] border border-brand-track bg-white p-3">
      <p className="flex items-center gap-2 text-sm font-bold text-brand-ink">
        <BadgeCheck className="size-[18px] shrink-0 fill-brand-accent-dark text-white" aria-hidden />
        {formatShare(coverage)} der Kalorien aus der Datenbank
      </p>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-brand-track" aria-hidden>
        <div className="bg-brand-accent-dark" style={{ width: `${percent}%` }} />
        <div className="bg-brand-orange" style={{ width: `${100 - percent}%` }} />
      </div>
      <p className="text-[13px] leading-snug text-brand-secondary">
        {coverage.fromDatabase} von {coverage.counted} Zutaten aus der Datenbank
        {coverage.estimated > 0 &&
          `, ${coverage.estimated} ${coverage.estimated === 1 ? "hat" : "haben"} die KI geschätzt`}
        .{hint ? ` ${hint}` : ""}
      </p>
    </div>
  );
}

type SearchState = { status: "idle" | "loading" | "done" | "missing" | "error"; results: FoodRef[] };

const SEARCH_RESULTS = 12;

/**
 * Searches the nutrient database while the user types. Common words also search
 * the BLS wording ("Eier" finds "Hühnerei roh"), and basic foods come before dishes.
 */
export function useFoodSearch(query: string): SearchState {
  const [state, setState] = useState<SearchState>({ status: "idle", results: [] });

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setState({ status: "idle", results: [] });
      return;
    }

    let cancelled = false;
    setState((current) => ({ ...current, status: "loading" }));
    const timer = window.setTimeout(async () => {
      const terms = manualSearchTerms(term);
      // More rows than shown, so basic foods further down still make it after re-ranking.
      const { data, error } = await createClient().rpc("search_nutrition_foods", {
        terms: terms.map((entry) => entry.term),
        per_term: 20,
      });
      if (cancelled) return;
      if (error) {
        // Until migration 032 runs there is nothing to search.
        const missing = ["PGRST202", "42883", "42P01", "PGRST205"].includes(error.code ?? "");
        if (!missing) console.error(error);
        setState({ status: missing ? "missing" : "error", results: [] });
        return;
      }
      const rows = (data ?? []) as Array<{
        term_index: number;
        code: string;
        name: string;
        kcal: number;
        protein: number | null;
        carbs: number | null;
        fat: number | null;
        score: number;
      }>;
      const ranked = rankSearchRows(
        rows,
        terms.map((entry) => entry.boost),
        SEARCH_RESULTS,
      );
      setState({
        status: "done",
        results: ranked.map((row) => ({
          code: row.code,
          name: row.name,
          kcal: Number(row.kcal),
          protein: row.protein === null ? null : Number(row.protein),
          carbs: row.carbs === null ? null : Number(row.carbs),
          fat: row.fat === null ? null : Number(row.fat),
        })),
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  return state;
}

const grams1 = (value: number) => `${value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} g`;
const macrosText = (food: FoodRef) =>
  [
    food.protein !== null ? `${grams1(food.protein)} Eiweiß` : null,
    food.carbs !== null ? `${grams1(food.carbs)} Kohlenh.` : null,
    food.fat !== null ? `${grams1(food.fat)} Fett` : null,
  ]
    .filter(Boolean)
    .join(" · ");

function SourceChip({ info }: { info: IngredientInfo }) {
  if (isFromDatabase(info)) {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-accent-bg px-2.5 text-[13px] font-bold text-brand-accent-dark">
        <BadgeCheck className="size-4 fill-brand-accent-dark text-white" aria-hidden />
        Aus der Datenbank
      </span>
    );
  }
  if (info.nutrition_source === "user") {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-chip-neutral px-2.5 text-[13px] font-bold text-brand-ink">
        <Pencil className="size-3.5" aria-hidden />
        Von dir eingetragen
      </span>
    );
  }
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#fdf3e1] px-2.5 text-[13px] font-bold text-[#8a5a00]">
      <AiChip className="bg-white/70" />
      Von der KI geschätzt
    </span>
  );
}

/**
 * A food from the database to pick, with its calories per 100 g.
 */
export function FoodOption({
  food,
  selected,
  meta,
  onSelect,
}: {
  food: FoodRef;
  selected: boolean;
  meta?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-transform active:scale-[0.99]",
        selected ? "border-brand-accent-dark bg-brand-accent-bg" : "border-brand-card-border bg-white",
      )}
    >
      <Database className="size-4 shrink-0 text-brand-accent-dark" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug text-brand-ink">{food.name}</span>
        <span className="block text-xs text-brand-secondary">{meta ?? `${formatKcal(food.kcal)} kcal pro 100 g`}</span>
      </span>
    </button>
  );
}

type OwnValues = { kcal: string; protein: string; carbs: string; fat: string };

const numberOrNull = (value: string) => {
  if (!value.trim()) return null;
  const number = Number(value.trim().replace(",", "."));
  return Number.isFinite(number) && number >= 0 ? number : null;
};

/**
 * Where an ingredient's calories come from, and (when `onSave` is given) a way to
 * change the food, the grams or to enter own values.
 */
export function IngredientNutritionSheet({
  line,
  info,
  onSave,
  onClose,
}: {
  line: string;
  info: IngredientInfo;
  onSave?: (info: IngredientInfo) => void;
  onClose: () => void;
}) {
  const editable = Boolean(onSave);
  const [food, setFood] = useState<FoodRef | null>(info.food);
  const [gramsText, setGramsText] = useState(info.grams ? String(info.grams).replace(".", ",") : "");
  const [query, setQuery] = useState("");
  const [ownOpen, setOwnOpen] = useState(info.nutrition_source === "user");
  const [own, setOwn] = useState<OwnValues>({
    kcal: info.nutrition_source === "user" && info.kcal !== null ? String(info.kcal) : "",
    protein: info.nutrition_source === "user" && info.protein !== null ? String(info.protein) : "",
    carbs: info.nutrition_source === "user" && info.carbs !== null ? String(info.carbs) : "",
    fat: info.nutrition_source === "user" && info.fat !== null ? String(info.fat) : "",
  });
  const search = useFoodSearch(query);
  const grams = parseGrams(gramsText);

  const preview = useMemo(() => {
    if (ownOpen) {
      const kcal = numberOrNull(own.kcal);
      return kcal === null
        ? null
        : { kcal, protein: numberOrNull(own.protein), carbs: numberOrNull(own.carbs), fat: numberOrNull(own.fat) };
    }
    if (food) return grams === null ? null : nutritionForGrams(food, grams);
    return { kcal: info.kcal ?? 0, protein: info.protein, carbs: info.carbs, fat: info.fat };
  }, [ownOpen, own, food, grams, info]);

  const save = () => {
    if (!onSave || !preview) return;
    if (ownOpen) {
      onSave({ ...withOwnValues(info, preview), grams: grams ?? info.grams });
    } else if (food && grams !== null) {
      onSave(withFood(info, food, grams));
    } else {
      onSave(info);
    }
    onClose();
  };

  const suggestion = !food && info.suggestion ? info.suggestion : null;

  return (
    <BottomSheet title={line} onClose={onClose}>
      <div className="space-y-4">
        <SourceChip info={info} />

        {isEstimated(info) && !food && (
          <p className="rounded-[14px] border border-[#f3e2bf] bg-[#fdf8ee] p-3 text-sm leading-relaxed text-brand-ink">
            Für diese Zutat gab es keinen sicheren Treffer in der Datenbank. Die KI schätzt{" "}
            <b>
              {formatGrams(info.grams)} mit {formatKcal(info.kcal ?? 0)} kcal
            </b>
            . Der Wert kann abweichen.
          </p>
        )}

        {food && !ownOpen && (
          <div className="space-y-1 rounded-[14px] border border-brand-track bg-brand-stat-bg p-3">
            <p className="text-xs text-brand-secondary">Zugeordnet zu</p>
            <p className="flex items-center gap-2 text-[15px] font-bold text-brand-ink">
              <Database className="size-4 shrink-0 text-brand-accent-dark" aria-hidden />
              {food.name}
            </p>
            <p className="text-[13px] text-brand-secondary">
              {formatKcal(food.kcal)} kcal pro 100 g
              {macrosText(food) && <span className="block text-xs">{macrosText(food)}</span>}
            </p>
          </div>
        )}

        {suggestion && editable && !ownOpen && (
          <div className="space-y-2">
            <p className="text-[13px] font-bold text-brand-ink">Vorschlag aus der Datenbank</p>
            <FoodOption food={suggestion} selected={false} onSelect={() => setFood(suggestion)} />
          </div>
        )}

        {editable ? (
          <div className="flex items-center gap-3">
            <label htmlFor="ingredient-grams" className="min-w-0 flex-1 text-[13px] font-bold text-brand-ink">
              Menge im ganzen Rezept
            </label>
            <div className="relative w-28 shrink-0">
              <input
                id="ingredient-grams"
                inputMode="decimal"
                value={gramsText}
                onChange={(event) => setGramsText(event.target.value)}
                className="h-11 w-full rounded-lg border border-input bg-white pl-3 pr-8 text-right text-base text-brand-ink outline-none focus:border-ring focus:ring-2 focus:ring-ring/50"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-brand-secondary">g</span>
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-brand-secondary">Menge: {formatGrams(info.grams)}</p>
        )}

        {preview && (
          <div className="space-y-1.5">
            <p className="text-[13px] font-bold text-brand-ink">Für diese Menge</p>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: "kcal", value: preview.kcal, unit: "", accent: true },
                { label: "Eiweiß", value: preview.protein, unit: " g" },
                { label: "Kohlenh.", value: preview.carbs, unit: " g" },
                { label: "Fett", value: preview.fat, unit: " g" },
              ].map((item) => (
                <div key={item.label} className="flex flex-col items-center rounded-[14px] bg-brand-stat-bg px-1 py-2.5">
                  <span className={cn("text-[17px] font-bold", item.accent ? "text-brand-accent-dark" : "text-brand-ink")}>
                    {item.value === null
                      ? "–"
                      : `${item.value.toLocaleString("de-DE", { maximumFractionDigits: item.accent ? 0 : 1 })}${item.unit}`}
                  </span>
                  <span className="text-xs text-brand-secondary">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {editable && !ownOpen && (
          <div className="space-y-2">
            <label htmlFor="food-search" className="text-[13px] font-bold text-brand-ink">
              {food ? "Andere Zuordnung suchen" : "In der Datenbank suchen"}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand-secondary" aria-hidden />
              <input
                id="food-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="z. B. Hefeflocken"
                className="h-11 w-full rounded-lg border border-input bg-white pl-9 pr-3 text-base text-brand-ink outline-none focus:border-ring focus:ring-2 focus:ring-ring/50"
              />
              {search.status === "loading" && (
                <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-brand-secondary" aria-hidden />
              )}
            </div>
            {search.status === "missing" && (
              <p className="text-xs text-brand-secondary">
                Die Nährwert-Datenbank braucht noch ein Datenbank-Update (Migration 032).
              </p>
            )}
            {search.status === "error" && <p className="text-xs text-brand-secondary">Suche gerade nicht möglich.</p>}
            {search.status === "done" && search.results.length === 0 && (
              <p className="text-xs text-brand-secondary">Nichts gefunden. Versuch ein allgemeineres Wort.</p>
            )}
            <div className="space-y-1.5">
              {search.results.map((result) => (
                <FoodOption
                  key={result.code}
                  food={result}
                  selected={food?.code === result.code}
                  onSelect={() => {
                    setFood(result);
                    setQuery("");
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {editable && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setOwnOpen((open) => !open)}
              className="flex items-center gap-2 text-sm font-semibold text-brand-ink"
            >
              {ownOpen ? <Database className="size-3.5" aria-hidden /> : <Pencil className="size-3.5" aria-hidden />}
              {ownOpen ? "Doch aus der Datenbank nehmen" : "Werte selbst eintragen, z. B. von der Packung"}
            </button>
            {ownOpen && (
              <p className="text-xs text-brand-secondary">Alle Werte für die ganze Menge im Rezept.</p>
            )}
            {ownOpen && (
              <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
                {(
                  [
                    ["kcal", "kcal"],
                    ["protein", "Eiweiß (g)"],
                    ["carbs", "Kohlenhydr. (g)"],
                    ["fat", "Fett (g)"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block space-y-1 text-xs font-semibold text-brand-secondary">
                    <span className="block">{label}</span>
                    <input
                      inputMode="decimal"
                      value={own[key]}
                      onChange={(event) => setOwn((current) => ({ ...current, [key]: event.target.value }))}
                      className="h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-brand-ink outline-none focus:border-ring focus:ring-2 focus:ring-ring/50"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {editable && (
          <button
            type="button"
            onClick={save}
            disabled={!preview || (Boolean(food) && !ownOpen && grams === null)}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-brand-accent-dark text-[15px] font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            Übernehmen
          </button>
        )}

        {(food || isFromDatabase(info)) && (
          <p className="text-[11px] leading-snug text-brand-secondary">
            Quelle: {BLS_CITATION}, Lizenz{" "}
            <a href={BLS_LICENSE_URL} target="_blank" rel="noopener noreferrer" className="underline">
              CC BY 4.0
            </a>
            . Werte auf die Menge im Rezept umgerechnet.
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
