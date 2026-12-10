"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, ChevronDown, Database, Search, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RecipeDraft } from "@/lib/recipe-draft";
import { ingredientLines } from "@/lib/ingredient-lines";
import type { IngredientInfo } from "@/lib/recipe-details";
import {
  formatShare,
  isEstimated,
  isFromDatabase,
  nutritionCoverage,
  nutritionForGrams,
  withDatabaseTotals,
  withFood,
} from "@/lib/nutrition-foods";
import { AiChip, formatKcal, IngredientNutritionSheet, NutritionSourceMark } from "./nutrition-source";

/**
 * Whether a freshly read recipe has AI-estimated ingredients worth checking
 * before it opens in the editor.
 */
export function needsNutritionReview(draft: RecipeDraft): boolean {
  const details = draft.details;
  if (!details || details.ingredients.length !== ingredientLines(draft.ingredients).length) return false;
  // Without any database match (e.g. before migration 032) there is nothing to compare with.
  return details.ingredients.some(isFromDatabase) && details.ingredients.some(isEstimated);
}

/**
 * The ingredients the AI had to estimate, each with the closest database food
 * to take over, keep the estimate, or search. Last step after reading a recipe
 * ("import"), and opened from the editor after "Neu berechnen" or to change
 * values later ("editor").
 */
export function NutritionReviewScreen({
  draft,
  onDone,
  onCancel,
  context = "import",
}: {
  draft: RecipeDraft;
  onDone: (draft: RecipeDraft) => void;
  onCancel: () => void;
  context?: "import" | "editor";
}) {
  const original = draft.details!.ingredients;
  const lines = useMemo(() => ingredientLines(draft.ingredients).map((entry) => entry.line), [draft.ingredients]);
  // Fixed when the screen opens, so a card stays in place once it is decided.
  const [reviewIndices] = useState(() => original.flatMap((info, index) => (isEstimated(info) ? [index] : [])));
  const [infos, setInfos] = useState<IngredientInfo[]>(original);
  const [decided, setDecided] = useState<Record<number, "taken" | "kept" | "changed">>({});
  const [sheetIndex, setSheetIndex] = useState<number | null>(null);
  const [databaseOpen, setDatabaseOpen] = useState(false);

  const result = useMemo(
    () => withDatabaseTotals({ ...draft, details: { ...draft.details!, ingredients: infos } }),
    [draft, infos],
  );
  const coverage = nutritionCoverage(infos);
  const open = reviewIndices.filter((index) => !decided[index]);
  const databaseIndices = infos.flatMap((info, index) =>
    isFromDatabase(info) && !reviewIndices.includes(index) ? [index] : [],
  );

  const setInfo = (index: number, info: IngredientInfo, decision: "taken" | "kept" | "changed") => {
    setInfos((current) => current.map((entry, i) => (i === index ? info : entry)));
    setDecided((current) => ({ ...current, [index]: decision }));
  };
  const undo = (index: number) => {
    setInfos((current) => current.map((entry, i) => (i === index ? original[index] : entry)));
    setDecided((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-brand-app-bg">
      <header className="sticky top-0 z-40 border-b border-brand-card-border bg-white">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-2 py-2 pl-4 pr-2">
          <div>
            <p className="text-xs font-semibold text-brand-secondary">
              {context === "import" ? "Letzter Schritt" : draft.name || "Rezept"}
            </p>
            <h1 className="font-heading text-lg font-bold text-brand-ink">Kalorien prüfen</h1>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Abbrechen"
            className="flex size-11 items-center justify-center rounded-xl text-brand-ink active:bg-brand-chip-neutral"
          >
            <X className="size-5" />
          </button>
        </div>
        {context === "import" && (
          <div className="h-[3px] bg-brand-track">
            <div className="h-full w-[96%] bg-brand-accent-dark" />
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3.5 p-4">
        {coverage && (
          <section aria-label="Zusammenfassung" className="space-y-2.5 rounded-2xl border border-brand-card-border bg-white p-3.5">
            <p className="flex items-baseline gap-1.5">
              <span className="font-heading text-3xl font-black text-brand-accent-dark">
                {result.calories !== null ? formatKcal(result.calories) : "–"}
              </span>
              <span className="text-[15px] text-brand-secondary">kcal pro Portion</span>
            </p>
            <div className="flex h-2 overflow-hidden rounded-full bg-brand-track" aria-hidden>
              <div className="bg-brand-accent-dark" style={{ width: `${Math.round(coverage.share * 100)}%` }} />
              <div className="bg-brand-orange" style={{ width: `${100 - Math.round(coverage.share * 100)}%` }} />
            </div>
            <p className="flex items-center gap-2 text-sm font-bold text-brand-ink">
              <BadgeCheck className="size-[18px] shrink-0 fill-brand-accent-dark text-white" aria-hidden />
              {formatShare(coverage)} aus der Datenbank · {coverage.fromDatabase} von {coverage.counted} Zutaten
            </p>
          </section>
        )}

        {open.length > 0 && (
          <div className="space-y-0.5">
            <h2 className="font-heading text-lg font-extrabold text-brand-ink">
              {open.length === 1 ? "1 Zutat kurz prüfen" : `${open.length} Zutaten kurz prüfen`}
            </h2>
            <p className="text-[13px] leading-snug text-brand-secondary">
              Diese Werte hat die KI geschätzt. Übernimm den Vorschlag aus der Datenbank oder behalte die Schätzung.
            </p>
          </div>
        )}

        {reviewIndices.map((index) => {
          const info = infos[index];
          const decision = decided[index];

          if (decision) {
            return (
              <div
                key={index}
                className={cn(
                  "flex items-center gap-2.5 rounded-[14px] border bg-white py-2 pl-3.5 pr-1.5",
                  isFromDatabase(info) ? "border-brand-track" : "border-[#f3e2bf]",
                )}
              >
                <NutritionSourceMark info={info} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-brand-ink">{lines[index]}</span>
                  <span className="block truncate text-xs text-brand-secondary">
                    {isFromDatabase(info)
                      ? `${info.food!.name} · ${formatKcal(info.kcal ?? 0)} kcal`
                      : info.nutrition_source === "user"
                        ? `Eigene Werte · ${formatKcal(info.kcal ?? 0)} kcal`
                        : `Schätzung behalten · ca. ${formatKcal(info.kcal ?? 0)} kcal`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => undo(index)}
                  aria-label="Rückgängig"
                  title="Rückgängig"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-brand-accent-dark active:bg-brand-accent-bg"
                >
                  <Undo2 className="size-[18px]" aria-hidden />
                </button>
              </div>
            );
          }

          const suggestion = info.suggestion;
          const suggested = suggestion && info.grams ? nutritionForGrams(suggestion, info.grams) : null;

          return (
            <article key={index} className="space-y-2.5 rounded-2xl border-[1.5px] border-[#f3e2bf] bg-white p-3.5">
              <div className="flex items-start gap-2.5">
                <AiChip className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold leading-snug text-brand-ink">{lines[index]}</span>
                  <span className="block text-[13px] font-semibold text-[#8a5a00]">
                    KI schätzt ca. {formatKcal(info.kcal ?? 0)} kcal
                  </span>
                </span>
              </div>
              {suggestion && suggested && (
                <div className="flex items-start gap-2.5 rounded-xl border border-brand-track bg-brand-stat-bg px-3 py-2.5">
                  <Database className="mt-0.5 size-4 shrink-0 text-brand-accent-dark" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-brand-ink">{suggestion.name}</span>
                    <span className="block text-xs text-brand-secondary">
                      Vorschlag aus der Datenbank · {formatKcal(suggested.kcal)} kcal
                    </span>
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                {suggestion && info.grams ? (
                  <button
                    type="button"
                    onClick={() => setInfo(index, withFood(info, suggestion, info.grams!), "taken")}
                    className="h-11 flex-1 rounded-xl bg-brand-accent-dark text-sm font-bold text-white transition-transform active:scale-[0.97]"
                  >
                    Übernehmen
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSheetIndex(index)}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-accent-dark text-sm font-bold text-white transition-transform active:scale-[0.97]"
                  >
                    <Search className="size-4" aria-hidden />
                    Suchen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInfo(index, { ...info, suggestion: null }, "kept")}
                  className="h-11 flex-1 rounded-xl border border-brand-input-border bg-white text-sm font-semibold text-brand-ink transition-transform active:scale-[0.97]"
                >
                  Schätzung behalten
                </button>
              </div>
              {suggestion && (
                <button
                  type="button"
                  onClick={() => setSheetIndex(index)}
                  className="text-[13px] font-semibold text-brand-accent-dark"
                >
                  Andere suchen oder selbst eintragen
                </button>
              )}
            </article>
          );
        })}

        {databaseIndices.length > 0 && (
          <section className="overflow-hidden rounded-2xl border border-brand-card-border bg-white">
            <button
              type="button"
              onClick={() => setDatabaseOpen((value) => !value)}
              aria-expanded={databaseOpen}
              className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left"
            >
              <NutritionSourceMark info={infos[databaseIndices[0]]} />
              <span className="flex-1 text-sm font-semibold text-brand-ink">
                {databaseIndices.length} {databaseIndices.length === 1 ? "Zutat" : "Zutaten"} aus der Datenbank
              </span>
              <ChevronDown className={cn("size-4 text-brand-secondary transition-transform", databaseOpen && "rotate-180")} />
            </button>
            {databaseOpen && (
              <ul className="px-3.5 pb-2">
                {databaseIndices.map((index) => (
                  <li key={index} className="border-t border-brand-divider">
                    <button
                      type="button"
                      onClick={() => setSheetIndex(index)}
                      className="flex w-full items-center gap-2.5 py-2 text-left text-sm"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-brand-ink">{lines[index]}</span>
                        <span className="block truncate text-xs text-brand-secondary">{infos[index].food?.name}</span>
                      </span>
                      <span className="shrink-0 text-[13px] text-brand-secondary">{formatKcal(infos[index].kcal ?? 0)} kcal</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>

      <footer className="sticky bottom-0 border-t border-brand-card-border bg-white">
        <div className="mx-auto w-full max-w-2xl space-y-2 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <p className="text-center text-xs text-brand-secondary">
            {open.length > 0 ? "Geschätzte Werte bleiben im Rezept markiert." : "Alles geprüft."}
          </p>
          <button
            type="button"
            onClick={() => onDone(result)}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-brand-accent-dark text-base font-bold text-white transition-transform active:scale-[0.98]"
          >
            {context === "import" ? "Weiter zum Rezept" : "Übernehmen"}
          </button>
        </div>
      </footer>

      {sheetIndex !== null && (
        <IngredientNutritionSheet
          key={sheetIndex}
          line={lines[sheetIndex]}
          info={infos[sheetIndex]}
          onSave={(info) => setInfo(sheetIndex, info, isFromDatabase(info) ? "taken" : "changed")}
          onClose={() => setSheetIndex(null)}
        />
      )}
    </div>
  );
}
