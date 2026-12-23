"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import type { PlannedMeal, Recipe } from "@/types/database";
import { MEAL_TYPE_LABELS } from "@/lib/meal-labels";
import {
  createWeekPlan,
  describePick,
  describeSettings,
  getAlternatives,
  getOpenSlots,
  replacePick,
  toPlanCandidate,
  weeksSincePlanned,
  type AutoPlanSettings,
  type PlanContext,
  type PlanPick,
  type PlanSlot,
} from "@/lib/auto-plan";
import { getDefaultServings } from "@/lib/households";
import { getMealRecipe } from "@/lib/planned-meal";
import { findOwnCopy, type SharedRecipe } from "@/lib/recipe-sharing";
import { getWeekDates } from "@/lib/week";
import { useMealPlanData, usePlanHistoryQuery } from "@/hooks/use-planner-data";
import { useApplyWeekPlan } from "@/hooks/use-planner-mutations";
import { useSelectedWeek } from "@/hooks/use-selected-week";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { WEEK_DAYS } from "./add-meal-screen";
import { sumMealNutrition } from "./day-summary";
import { useDiscoverQuery } from "./discover-recipes";
import type { NutritionTargetSettings } from "./nutrition-target-settings";
import { RecipePlaceholder } from "./recipe-placeholder";
import { useScreenStack } from "./screen-stack";
import { SubPage } from "./sub-page";
import { getTodayInWeek } from "./week-suggestion-card";
import { WeekSuggestionSettings } from "./week-suggestion-settings";

const SHORT_DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MEAL_ORDER = ["breakfast", "lunch", "dinner", "snack", "extra"];
const ALTERNATIVES_SHOWN = 3;
const NO_SHARED_RECIPES: SharedRecipe[] = [];

const isSlot = (slot: PlanSlot) => (pick: PlanSlot) => pick.day === slot.day && pick.meal === slot.meal;

/**
 * "Woche vorschlagen": a suggestion for the selected week's open meals. Nothing
 * is saved until it is accepted; every meal can be swapped or left empty first.
 */
export function WeekSuggestionScreen({
  settings,
  onSettingsChange,
  nutritionTargets,
  onBack,
}: {
  settings: AutoPlanSettings;
  onSettingsChange: (settings: AutoPlanSettings) => void;
  nutritionTargets: NutritionTargetSettings;
  onBack: () => void;
}) {
  const { openScreen } = useScreenStack();
  const { monday, weekKey, label: weekLabel, isCurrentWeek } = useSelectedWeek();
  const { recipes, tagsById, plannedMeals, household, isSharedHousehold, loading } = useMealPlanData();
  // Without earlier plans (offline, an error) there is still a suggestion.
  const history = usePlanHistoryQuery(true);
  const discover = useDiscoverQuery("", settings.discover);
  const applyPlan = useApplyWeekPlan();

  const [picks, setPicks] = useState<PlanPick[] | null>(null);
  const [openSlot, setOpenSlot] = useState<PlanSlot | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const recipesById = useMemo(() => new Map(recipes.map((recipe) => [recipe.id, recipe])), [recipes]);
  // Recipes the user already has a copy of are planned as that copy.
  const sharedRecipes = useMemo(
    () =>
      settings.discover
        ? (discover.data ?? NO_SHARED_RECIPES).filter(
            (recipe) => !recipesById.has(recipe.id) && !findOwnCopy(recipe, recipes),
          )
        : NO_SHARED_RECIPES,
    [settings.discover, discover.data, recipes, recipesById],
  );
  const sharedById = useMemo(() => new Map(sharedRecipes.map((recipe) => [recipe.id, recipe])), [sharedRecipes]);

  const context = useMemo<PlanContext>(() => {
    const weeksAgo = history.data ? weeksSincePlanned(history.data, weekKey) : null;
    const target = (enabled: boolean, value: number) =>
      nutritionTargets.show_nutrition && enabled && value > 0 ? value : null;
    return {
      candidates: [
        ...recipes.map((recipe) =>
          toPlanCandidate(recipe, tagsById[recipe.id] ?? [], weeksAgo ? weeksAgo.get(recipe.id) ?? null : undefined),
        ),
        ...sharedRecipes.map((recipe) =>
          // Shared recipes never come with a rating and were never planned here.
          toPlanCandidate({ ...(recipe as unknown as Recipe), rating: null }, recipe.tags ?? [], null, true),
        ),
      ],
      settings,
      planned: plannedMeals,
      plannedNutrition: SHORT_DAYS.map((_, day) =>
        sumMealNutrition(plannedMeals.filter((meal) => meal.day_of_week === day), recipesById, isSharedHousehold),
      ),
      targets: {
        calories: target(nutritionTargets.calories_target_enabled, nutritionTargets.calories_target),
        protein: target(nutritionTargets.protein_target_enabled, nutritionTargets.protein_target),
      },
    };
  }, [
    history.data,
    weekKey,
    recipes,
    tagsById,
    sharedRecipes,
    settings,
    plannedMeals,
    recipesById,
    isSharedHousehold,
    nutritionTargets,
  ]);

  const suggest = () =>
    setPicks(createWeekPlan(getOpenSlots(settings, plannedMeals, getTodayInWeek(isCurrentWeek)), context));

  const ready = !loading && !history.isLoading && !discover.isLoading;
  useEffect(() => {
    if (ready && !picks) suggest();
    // Only when there is no suggestion yet: a refresh in the background must not
    // replace what the user has been swapping.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, picks]);

  // A recipe from "Entdecken" may have been saved since (from its page, or by an
  // attempt to accept that failed later); the copy takes its place. Deleted ones go.
  const currentRecipeId = (id: string): string | null => {
    if (recipesById.has(id) || sharedById.has(id)) return id;
    const saved = discover.data?.find((recipe) => recipe.id === id);
    return (saved && findOwnCopy(saved, recipes)?.id) ?? null;
  };

  // A household member may fill a slot while this is open.
  const shownPicks = (picks ?? [])
    .filter((pick) => !plannedMeals.some((meal) => meal.day_of_week === pick.day && meal.meal_type === pick.meal))
    .map((pick) => {
      const recipeId = pick.recipeId && currentRecipeId(pick.recipeId);
      return recipeId === pick.recipeId ? pick : { ...pick, recipeId, leftoverOf: recipeId ? pick.leftoverOf : null };
    });
  const chosen = shownPicks.filter((pick) => pick.recipeId !== null);
  const weekDates = getWeekDates(monday);
  const findRecipe = (id: string) => recipesById.get(id) ?? sharedById.get(id);

  const replace = (slot: PlanSlot, recipeId: string | null) => {
    if (navigator.vibrate) navigator.vibrate(5);
    setPicks(replacePick(shownPicks, slot, recipeId, context));
  };

  const swap = (slot: PlanSlot) => {
    const next = getAlternatives(slot, shownPicks, context)[0];
    if (next) replace(slot, next);
    else toast("Dafür gibt es gerade kein anderes passendes Rezept.");
  };

  const accept = () =>
    applyPlan.mutate(
      {
        servingSize: getDefaultServings(household),
        meals: chosen.map((pick) => {
          const shared = sharedById.get(pick.recipeId!);
          return {
            dayIndex: pick.day,
            mealType: pick.meal,
            recipe: shared ? { shared } : { id: pick.recipeId! },
          };
        }),
      },
      { onSuccess: onBack },
    );

  const days = SHORT_DAYS.map((_, day) => ({
    day,
    rows: [
      ...plannedMeals
        .filter((meal) => meal.day_of_week === day && getMealRecipe(meal, recipesById))
        .map((meal) => ({ meal: meal.meal_type, planned: meal, pick: null })),
      ...shownPicks.filter((pick) => pick.day === day).map((pick) => ({ meal: pick.meal, planned: null, pick })),
    ].sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal)),
  })).filter(({ rows }) => rows.some((row) => row.pick));

  const selected = openSlot ? shownPicks.find(isSlot(openSlot)) : undefined;

  return (
    <>
      <SubPage
        title="Wochenvorschlag"
        subtitle={`${weekLabel} · noch nicht gespeichert`}
        onBack={onBack}
        tone="muted"
        headerExtra={
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-h-11 w-full touch-manipulation items-center justify-between gap-3 rounded-xl bg-white px-3.5 py-2 text-left text-[13px] ring-1 ring-brand-card-border transition-transform active:scale-[0.98]"
          >
            <span className="min-w-0 font-semibold text-brand-ink">{describeSettings(settings)}</span>
            <span className="shrink-0 font-bold text-brand-accent-dark">Anpassen</span>
          </button>
        }
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={suggest}
              disabled={!ready || applyPlan.isPending || shownPicks.length === 0}
              className="h-[52px] shrink-0 rounded-[14px] bg-brand-chip-neutral px-4 text-[15px] font-bold text-brand-ink transition-transform active:scale-[0.97] disabled:opacity-50"
            >
              Neu mischen
            </button>
            <button
              type="button"
              onClick={accept}
              disabled={chosen.length === 0 || applyPlan.isPending}
              className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-brand-accent-dark text-base font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              {applyPlan.isPending && <Loader2 className="size-4 animate-spin" />}
              {applyPlan.isPending ? "Wird eingeplant" : `${chosen.length} übernehmen`}
            </button>
          </div>
        }
      >
        {!picks ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Lädt">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-[124px] rounded-2xl" />
            ))}
          </div>
        ) : days.length === 0 ? (
          <EmptyNote title="Hier ist nichts mehr offen">
            Alle gewählten Mahlzeiten sind geplant oder schon vorbei. Unter „Anpassen“ kannst du weitere dazunehmen.
          </EmptyNote>
        ) : (
          <>
            {chosen.length === 0 && (
              <EmptyNote title="Noch keine passenden Rezepte">
                {settings.discover
                  ? "Leg ein paar Rezepte an, dann füllt sich die Woche."
                  : "Leg Rezepte an oder schalte unter „Anpassen“ Rezepte aus Entdecken dazu."}
              </EmptyNote>
            )}
            <ol className="space-y-2.5">
              {days.map(({ day, rows }) => (
                <li key={day} className="flex gap-3">
                  <div className="flex w-10 shrink-0 flex-col items-center pt-2.5">
                    <span className="text-[11px] font-bold text-brand-tertiary">{SHORT_DAYS[day]}</span>
                    <span className="font-heading text-[17px] font-extrabold leading-[34px] text-brand-ink">
                      {weekDates[day]}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 rounded-2xl bg-white py-1 pl-3 pr-1 ring-1 ring-brand-card-border">
                    {rows.map(({ meal, planned, pick }) =>
                      pick ? (
                        <PickRow
                          key={meal}
                          pick={pick}
                          recipe={pick.recipeId ? findRecipe(pick.recipeId) : undefined}
                          shared={pick.recipeId !== null && sharedById.has(pick.recipeId)}
                          note={describePick(pick, shownPicks, context)}
                          disabled={applyPlan.isPending}
                          onOpen={() => setOpenSlot(pick)}
                          onSwap={() => swap(pick)}
                        />
                      ) : (
                        <PlannedRow key={planned.id} meal={planned} recipesById={recipesById} />
                      ),
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </SubPage>

      {selected && (
        <AlternativesSheet
          pick={selected}
          picks={shownPicks}
          context={context}
          findRecipe={findRecipe}
          onChoose={(recipeId) => {
            replace(selected, recipeId);
            setOpenSlot(null);
          }}
          onShowRecipe={() => {
            const own = recipesById.get(selected.recipeId!);
            const shared = sharedById.get(selected.recipeId!);
            setOpenSlot(null);
            if (own) openScreen({ kind: "recipe-preview", recipe: own });
            else if (shared) openScreen({ kind: "shared-recipe", recipe: shared });
          }}
          onClose={() => setOpenSlot(null)}
        />
      )}

      {settingsOpen && (
        <WeekSuggestionSettings
          settings={settings}
          hasGoals={context.targets.calories !== null || context.targets.protein !== null}
          onApply={(next) => {
            onSettingsChange(next);
            // Suggested anew once everything the new settings need is loaded.
            setPicks(null);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </>
  );
}

function EmptyNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-6 py-8 text-center">
      <p className="font-heading text-lg font-extrabold text-brand-ink">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-brand-secondary">{children}</p>
    </div>
  );
}

function Thumbnail({ recipe, className }: { recipe?: Pick<Recipe, "name" | "image_url">; className: string }) {
  return (
    <span className={cn("shrink-0 overflow-hidden bg-brand-chip-neutral", className)}>
      {recipe?.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={recipe.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        recipe && <RecipePlaceholder name={recipe.name} />
      )}
    </span>
  );
}

const DiscoverBadge = () => (
  <span className="mr-1.5 rounded-full bg-brand-accent-bg px-1.5 py-0.5 text-[11px] font-bold text-brand-accent-dark">
    Aus Entdecken
  </span>
);

function PickRow({
  pick,
  recipe,
  shared,
  note,
  disabled,
  onOpen,
  onSwap,
}: {
  pick: PlanPick;
  recipe?: Pick<Recipe, "name" | "image_url">;
  shared: boolean;
  note: string;
  disabled: boolean;
  onOpen: () => void;
  onSwap: () => void;
}) {
  const mealLabel = MEAL_TYPE_LABELS[pick.meal];
  const name = recipe?.name ?? "Bleibt frei";

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        aria-label={`${WEEK_DAYS[pick.day]}, ${mealLabel}: ${name}. Auswahl öffnen`}
        className="flex min-h-14 min-w-0 flex-1 touch-manipulation items-center gap-2.5 py-1 text-left transition-transform active:scale-[0.98]"
      >
        <Thumbnail recipe={recipe} className="size-10 rounded-[10px] text-xl" />
        <span className="min-w-0">
          <span className={cn("block truncate text-sm font-bold", recipe ? "text-brand-ink" : "text-brand-secondary")}>
            {name}
          </span>
          <span className="block truncate text-xs text-brand-secondary">
            {shared && <DiscoverBadge />}
            {[mealLabel, recipe ? note : "tippen zum Aussuchen"].filter(Boolean).join(" · ")}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onSwap}
        disabled={disabled}
        aria-label={recipe ? `${name} tauschen` : `${WEEK_DAYS[pick.day]}, ${mealLabel}: etwas vorschlagen`}
        className="flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-brand-accent-dark transition-transform active:scale-90 active:bg-black/5"
      >
        <RefreshCw className="size-[18px]" />
      </button>
    </div>
  );
}

function PlannedRow({ meal, recipesById }: { meal: PlannedMeal; recipesById: Map<string, Recipe> }) {
  const { recipe } = getMealRecipe(meal, recipesById)!;

  return (
    <div className="flex min-h-14 items-center gap-2.5 py-1 pr-3 opacity-70">
      <Thumbnail recipe={recipe} className="size-10 rounded-[10px] text-xl" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-brand-ink">{recipe.name}</span>
        <span className="block truncate text-xs text-brand-secondary">
          {MEAL_TYPE_LABELS[meal.meal_type]} · schon geplant
        </span>
      </span>
    </div>
  );
}

function AlternativesSheet({
  pick,
  picks,
  context,
  findRecipe,
  onChoose,
  onShowRecipe,
  onClose,
}: {
  pick: PlanPick;
  picks: PlanPick[];
  context: PlanContext;
  findRecipe: (id: string) => Pick<Recipe, "name" | "image_url"> | undefined;
  onChoose: (recipeId: string | null) => void;
  onShowRecipe: () => void;
  onClose: () => void;
}) {
  const current = pick.recipeId ? findRecipe(pick.recipeId) : undefined;
  const alternatives = getAlternatives(pick, picks, context).slice(0, ALTERNATIVES_SHOWN);

  return (
    <BottomSheet
      title={`${WEEK_DAYS[pick.day]}, ${MEAL_TYPE_LABELS[pick.meal]}`}
      description={current ? `Statt „${current.name}“` : "Noch frei"}
      onClose={onClose}
    >
      <div className="space-y-4">
        {alternatives.length === 0 ? (
          <p className="py-2 text-sm text-brand-secondary">Dafür gibt es gerade kein anderes passendes Rezept.</p>
        ) : (
          <ul className="divide-y divide-brand-divider">
            {alternatives.map((id) => {
              const recipe = findRecipe(id);
              const shared = context.candidates.some((candidate) => candidate.id === id && candidate.shared);
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onChoose(id)}
                    className="flex min-h-[68px] w-full touch-manipulation items-center gap-3 py-2 text-left transition-transform active:scale-[0.98]"
                  >
                    <Thumbnail recipe={recipe} className="size-[52px] rounded-xl text-2xl" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold text-brand-ink">{recipe?.name}</span>
                      <span className="block truncate text-[13px] text-brand-secondary">
                        {shared && <DiscoverBadge />}
                        {describePick({ ...pick, recipeId: id, leftoverOf: null }, picks, context)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {current && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onShowRecipe}
              className="h-12 rounded-[14px] bg-brand-chip-neutral text-sm font-bold text-brand-ink transition-transform active:scale-[0.97]"
            >
              Rezept ansehen
            </button>
            <button
              type="button"
              onClick={() => onChoose(null)}
              className="h-12 rounded-[14px] bg-brand-chip-neutral text-sm font-bold text-brand-ink transition-transform active:scale-[0.97]"
            >
              Freilassen
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
