"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquarePlus, Plus, Users, WifiOff } from "lucide-react";
import { MealWeekView, useViewMode, ViewModeToggle, WeekSwitcher } from "./meal-week-view";
import { RecipeLibrary } from "./recipe-library";
import { DesktopNavRail, type DesktopPanelTab } from "./desktop-nav-rail";
import { SidePanel } from "./side-panel";
import { RecipeEditor } from "./recipe-editor";
import { RecipeCreateScreen } from "./recipe-create-screen";
import { RecipeView } from "./recipe-view";
import { SharedRecipeScreen } from "./shared-recipe-screen";
import { ProfileScreen, profileInitial } from "./profile-screen";
import { CookingMode } from "./cooking-mode";
import { AddMealScreen } from "./add-meal-screen";
import { WeekSuggestionScreen } from "./week-suggestion-screen";
import { ShoppingList } from "./shopping-list";
import { MobileTabBar, type MobileTab } from "./mobile-tab-bar";
import { FeedbackPopover } from "./feedback-popover";
import { WhatsNewScreen } from "./whats-new-screen";
import { HouseholdScreen, HouseholdsScreen } from "./household-screens";
import { useRewardThanks } from "./feedback-rewards";
import { PantryStaplesScreen, usePantryStaples } from "./pantry-staples-settings";
import {
  isPanelScreen,
  ScreenStackProvider,
  useScreenStack,
  type Screen,
  type ScreenEntry,
} from "./screen-stack";
import type { Recipe } from "@/types/database";
import {
  NutritionTargetsScreen,
  useNutritionTargets,
} from "./nutrition-target-settings";
import { generateShoppingListFromPlannedMeals } from "@/lib/shopping-list";
import { collectIngredientNames } from "@/lib/editable-recipe";
import { takeSharedContent } from "@/lib/share-target";
import { QueryProvider } from "@/lib/query-provider";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth/context";
import { useMealPlanData, useProfileQuery, useRecipesQuery } from "@/hooks/use-planner-data";
import { SelectedWeekProvider, useSelectedWeek } from "@/hooks/use-selected-week";
import { markOp, useShoppingRealtime, useShoppingStore } from "@/hooks/use-shopping-store";
import { useWeekRealtime } from "@/hooks/use-week-realtime";
import { useHouseholdGoneNotice } from "@/hooks/use-households";
import { getDefaultServings, householdLabel } from "@/lib/households";
import { useDeleteRecipe } from "@/hooks/use-planner-mutations";
import { sumMealNutrition } from "./day-summary";
import { useAutoPlanSettings } from "@/hooks/use-auto-plan-settings";
import { useEntrance } from "@/hooks/use-entrance";
import { useMediaQuery } from "@/hooks/use-media-query";

export function MealPlannerMain() {
  return (
    <QueryProvider>
      <SelectedWeekProvider>
        <ScreenStackProvider>
          <MealPlanner />
        </ScreenStackProvider>
      </SelectedWeekProvider>
    </QueryProvider>
  );
}

function useIsOnline() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return online;
}

// day_of_week in this app is Monday=0..Sunday=6.
const getTodayDayIndex = () => (new Date().getDay() + 6) % 7;

function MealPlanner() {
  const { stack, openScreen, replaceScreen, closeScreen } = useScreenStack();
  const [nutritionTargets, setNutritionTargets] = useNutritionTargets();
  const [pantryStaples, setPantryStaples] = usePantryStaples();
  const [autoPlanSettings, setAutoPlanSettings] = useAutoPlanSettings();
  const [mobileTab, setMobileTab] = useState<MobileTab>("plan");
  const [viewMode, setViewMode] = useViewMode();
  const { user } = useAuth();
  const { data: profile } = useProfileQuery();
  const [desktopRightPanelTab, setDesktopRightPanelTab] = useState<DesktopPanelTab>("mine");
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const isOnline = useIsOnline();
  // Thanks once for each feedback that earned Premium days.
  useRewardThanks();
  // Where feedback was opened from, or null while the feedback card is closed.
  const [feedbackContext, setFeedbackContext] = useState<string | null>(null);

  const mealPlanData = useMealPlanData();
  const selectedWeek = useSelectedWeek();
  const deleteRecipe = useDeleteRecipe();
  const { household, isSharedHousehold } = mealPlanData;
  const { data: ownRecipes } = useRecipesQuery();
  const defaultServings = getDefaultServings(household);
  // The other members' changes to the shown week arrive live.
  useWeekRealtime();
  // Says once when a shared household was deleted or the user was removed.
  useHouseholdGoneNotice();
  const panelTab = desktopRightPanelTab === "household" && !isSharedHousehold ? "mine" : desktopRightPanelTab;

  // Checks, own items and settings of the list, shared live in the household.
  const shoppingStore = useShoppingStore();
  useShoppingRealtime();
  const { excludedRecipeIds, extras: shoppingExtras } = shoppingStore.state;
  const toggleShoppingRecipe = (recipeId: string) => {
    const op = markOp("excluded_recipe", recipeId, !excludedRecipeIds.includes(recipeId));
    if (op) shoppingStore.apply(op);
  };
  const removeShoppingExtra = (id: string) => shoppingStore.apply({ type: "remove-item", id });

  const shoppingListItems = useMemo(
    () =>
      generateShoppingListFromPlannedMeals(mealPlanData.plannedMeals, mealPlanData.recipes, {
        excludedRecipeIds,
        extras: shoppingExtras,
      }),
    [mealPlanData.plannedMeals, mealPlanData.recipes, excludedRecipeIds, shoppingExtras],
  );

  // Each planned recipe once, in plan order, for leaving it off the list.
  const shoppingRecipes = useMemo(() => {
    const recipesById = new Map(mealPlanData.recipes.map((recipe) => [recipe.id, recipe]));
    const ids = [...new Set(mealPlanData.plannedMeals.flatMap((meal) => meal.recipe_id ?? []))];
    return ids.flatMap((id) => {
      const recipe = recipesById.get(id);
      return recipe
        ? [{ id, name: recipe.name, excluded: excludedRecipeIds.includes(id) }]
        : [];
    });
  }, [mealPlanData.plannedMeals, mealPlanData.recipes, excludedRecipeIds]);

  const ingredientSuggestions = useMemo(
    () => collectIngredientNames(mealPlanData.recipes),
    [mealPlanData.recipes],
  );

  const existingTags = useMemo(
    () =>
      [...new Set(Object.values(mealPlanData.tagsById).flat())].sort((a, b) =>
        a.localeCompare(b, "de"),
      ),
    [mealPlanData.tagsById],
  );

  // What is left of today's targets, so "Aus Idee" can fit a recipe into the day.
  const targetHint = useMemo(() => {
    // Only today's meals count, and they are only loaded while this week is shown.
    if (!nutritionTargets.show_nutrition || !selectedWeek.isCurrentWeek) return null;
    const recipesById = new Map(mealPlanData.recipes.map((recipe) => [recipe.id, recipe]));
    const todayMeals = mealPlanData.plannedMeals.filter(
      (meal) => meal.day_of_week === getTodayDayIndex(),
    );
    const planned = sumMealNutrition(todayMeals, recipesById, isSharedHousehold);
    const parts: string[] = [];

    if (nutritionTargets.calories_target_enabled) {
      const left = Math.round(nutritionTargets.calories_target - planned.calories);
      if (left < 150) return null;
      parts.push(`${left} kcal`);
    }

    if (nutritionTargets.protein_target_enabled) {
      const left = Math.round(nutritionTargets.protein_target - planned.protein);
      if (left > 0) parts.push(`${left} g Protein`);
    }

    return parts.length > 0 ? parts.join(" · ") : null;
  }, [mealPlanData.recipes, mealPlanData.plannedMeals, nutritionTargets, selectedWeek.isCurrentWeek, isSharedHousehold]);

  // Content shared into the app from another app (see public/sw.js).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("shared")) return;

    window.history.replaceState(window.history.state, "", window.location.pathname);

    void takeSharedContent().then((sharedContent) => {
      const fallback = {
        url: params.get("url") ?? "",
        text: [params.get("title"), params.get("text")].filter(Boolean).join("\n"),
        files: [],
      };
      const content = sharedContent ?? (fallback.url || fallback.text ? fallback : null);

      if (content) openScreen({ kind: "recipe-create", sharedContent: content });
    });
  }, [openScreen]);

  const handleRecipeDelete = (recipe: Recipe) => {
    closeScreen();
    deleteRecipe(recipe);
  };

  // Stored with feedback to help reproduce bugs.
  const currentContext = () =>
    window.matchMedia("(min-width: 1024px)").matches
      ? `Desktop · ${panelTab}`
      : `Mobil · ${mobileTab}`;

  const toggleFeedback = (context = currentContext()) =>
    setFeedbackContext((open) => (open === null ? context : null));

  const avatar = (
    <button
      type="button"
      onClick={() => openScreen({ kind: "profile" })}
      aria-label="Profil"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-accent-bg font-heading text-[15px] font-extrabold text-brand-accent-dark transition-transform active:scale-90"
    >
      {profileInitial(profile?.displayName, user?.email)}
    </button>
  );

  const renderScreen = (screen: Screen) => {
    switch (screen.kind) {
      case "recipe-form":
        return (
          <RecipeEditor
            recipe={screen.recipe}
            recipeTags={screen.recipe ? mealPlanData.tagsById[screen.recipe.id] : undefined}
            draft={screen.draft}
            draftImage={screen.draftImage}
            ingredientSuggestions={ingredientSuggestions}
            existingTags={existingTags}
            onBack={closeScreen}
            onSaved={closeScreen}
          />
        );
      case "recipe-create":
        return (
          <RecipeCreateScreen
            sharedContent={screen.sharedContent}
            targetHint={targetHint}
            onBack={closeScreen}
            onManual={() => replaceScreen({ kind: "recipe-form" })}
            onDraftReady={(draft, cover) =>
              replaceScreen({ kind: "recipe-form", draft, draftImage: cover })
            }
          />
        );
      case "recipe-preview":
        return (
          <RecipeView
            recipe={screen.recipe}
            tags={mealPlanData.tagsById[screen.recipe.id] ?? []}
            initialServings={screen.servings}
            plannedMealId={screen.plannedMealId}
            onBack={closeScreen}
            // Replace so saving the form returns to the list, not a stale preview.
            onEdit={(recipe) => replaceScreen({ kind: "recipe-form", recipe })}
            onDelete={handleRecipeDelete}
            onCook={(recipe, servings) => openScreen({ kind: "cooking-mode", recipe, servings })}
            onOpenCopy={(copy) => replaceScreen({ kind: "recipe-preview", recipe: copy, servings: screen.servings })}
          />
        );
      case "cooking-mode":
        return <CookingMode recipe={screen.recipe} servings={screen.servings} onBack={closeScreen} />;
      case "shared-recipe":
        return <SharedRecipeScreen recipe={screen.recipe} onBack={closeScreen} />;
      case "profile":
        return (
          <ProfileScreen
            targets={nutritionTargets}
            pantryStaples={pantryStaples}
            onFeedback={() => toggleFeedback("Profil")}
            onBack={closeScreen}
          />
        );
      case "add-meal":
        return (
          <AddMealScreen
            dayOfWeek={screen.dayIndex}
            mealType={screen.mealType}
            nutritionTargets={nutritionTargets}
            onBack={closeScreen}
            onMealAdded={closeScreen}
          />
        );
      case "week-suggestion":
        return (
          <WeekSuggestionScreen
            settings={autoPlanSettings}
            onSettingsChange={setAutoPlanSettings}
            nutritionTargets={nutritionTargets}
            onBack={closeScreen}
          />
        );
      case "nutrition-targets":
        return (
          <NutritionTargetsScreen
            targets={nutritionTargets}
            onBack={closeScreen}
            onChange={setNutritionTargets}
          />
        );
      case "whats-new":
        return <WhatsNewScreen onBack={closeScreen} />;
      case "households":
        return <HouseholdsScreen onBack={closeScreen} />;
      case "household":
        return <HouseholdScreen householdId={screen.householdId} onBack={closeScreen} />;
      case "pantry-staples":
        return (
          <PantryStaplesScreen
            staples={pantryStaples}
            onBack={closeScreen}
            onChange={setPantryStaples}
          />
        );
    }
  };

  const topEntry = stack[stack.length - 1];
  const inPanel = (entry: ScreenEntry) => isDesktop && isPanelScreen(entry.screen);
  const panelOpen = topEntry !== undefined && inPanel(topEntry);
  const fullPageOpen = topEntry !== undefined && !panelOpen;
  const panelEntries = stack.filter(inPanel);
  // Own recipes only; mealPlanData.recipes also holds the other members' ones.
  const recipeCount = ownRecipes ? ownRecipes.recipes.length : null;

  const panelHeading = {
    mine: {
      title: "Meine Rezepte",
      subtitle: recipeCount === null ? "Zum Planen auf einen Tag ziehen" : `${recipeCount} · zum Planen auf einen Tag ziehen`,
    },
    household: {
      title: "Haushalt",
      subtitle: household ? `Alle Rezepte in „${householdLabel(household)}“` : "Alle Rezepte im Haushalt",
    },
    discover: { title: "Entdecken", subtitle: "Rezepte, die andere geteilt haben" },
    shopping: {
      title: "Einkaufsliste",
      subtitle: selectedWeek.isCurrentWeek ? "Aus den Mahlzeiten dieser Woche" : selectedWeek.label,
    },
  }[panelTab];

  return (
    <>
      {/* The planner stays mounted underneath open screens so it keeps its state.
          On desktop it stays visible next to the side panel. */}
      <div
        className={cn(
          "min-h-screen bg-brand-app-bg pb-[calc(6rem+env(safe-area-inset-bottom))] lg:flex lg:h-dvh lg:min-h-0 lg:pb-0",
          fullPageOpen && "hidden lg:hidden",
        )}
      >
        <DesktopNavRail
          value={panelTab}
          onChange={setDesktopRightPanelTab}
          showHousehold={isSharedHousehold}
        />

        <div className="lg:flex lg:min-w-0 lg:flex-1 lg:flex-col">
          <header className="sticky top-0 z-40 border-b border-brand-card-border bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
            <div className="flex h-[60px] items-center justify-between gap-3 px-4 lg:px-6">
              <h1 className="flex min-w-0 items-center gap-2 font-heading text-[22px] font-extrabold text-brand-ink">
                {mobileTab === "plan" ? (
                  <>
                    <span aria-hidden="true" className="text-[26px] lg:hidden">🥗</span>
                    {isSharedHousehold ? (
                      // Next to the household's name there is no room for the app's
                      // name on phones and tablets; screen readers still get it.
                      <span className="sr-only lg:not-sr-only">Tischleinplandich</span>
                    ) : (
                      <>
                        <span className="sm:hidden">Tischlein</span>
                        <span className="hidden sm:inline">Tischleinplandich</span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span className="lg:hidden">{mobileTab === "shopping" ? "Einkauf" : "Rezepte"}</span>
                    <span className="hidden lg:inline">Tischleinplandich</span>
                  </>
                )}
              </h1>
              {household && isSharedHousehold && (
                // Planning happens in this household; tapping it leads to switching.
                <button
                  type="button"
                  onClick={() => openScreen({ kind: "households" })}
                  aria-label={`Haushalt: ${householdLabel(household)}. Wechseln`}
                  className="mr-auto flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-brand-accent-bg px-3 text-[13px] font-bold text-brand-accent-dark transition-transform active:scale-95"
                >
                  <Users className="size-3.5 shrink-0" strokeWidth={2.4} />
                  <span className="truncate">{householdLabel(household)}</span>
                </button>
              )}
              <div className="flex shrink-0 items-center gap-2">
                <div className={cn(mobileTab !== "plan" && "hidden lg:block")}>
                  <ViewModeToggle value={viewMode} onChange={setViewMode} />
                </div>
                <button
                  type="button"
                  onClick={() => openScreen({ kind: "recipe-create" })}
                  className="hidden h-9 shrink-0 items-center gap-1.5 rounded-xl bg-brand-accent-dark px-3.5 text-sm font-bold text-white transition-transform active:scale-[0.97] lg:flex"
                >
                  <Plus className="size-4" strokeWidth={2.5} />
                  Rezept hinzufügen
                </button>
                <button
                  type="button"
                  onClick={() => toggleFeedback()}
                  data-feedback-trigger
                  aria-label="Feedback senden"
                  aria-expanded={feedbackContext !== null}
                  className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-brand-chip-neutral text-brand-secondary transition-transform active:scale-90 lg:flex"
                >
                  <MessageSquarePlus className="size-[18px]" />
                </button>
                {avatar}
              </div>
            </div>
          </header>

          {!isOnline && (
            <div
              role="status"
              className="mx-4 mt-3 flex items-center gap-2 rounded-full bg-[#fdf0d5] px-4 py-2 text-[13px] font-semibold text-[#7a4f0e] lg:mx-6"
            >
              <WifiOff className="size-4 shrink-0" />
              Offline · Änderungen werden gespeichert, sobald du wieder online bist
            </div>
          )}

          <main className="p-3 sm:p-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:p-0">
            {/* Desktop: plan and panel side by side, each scrolling by itself. The
                week gets the room in week view; in day view the plan shrinks to
                the phone-sized column and the recipes get the room. */}
            <div
              className={cn(
                "hidden gap-5 px-6 pt-5 motion-safe:transition-[grid-template-columns] motion-safe:duration-300 lg:grid lg:min-h-0 lg:flex-1",
                viewMode === "week"
                  ? "lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]"
                  : "lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[440px_minmax(0,1fr)]",
              )}
            >
              {/* Both columns are positioned so absolute children (sr-only labels,
                  remove buttons) stay inside them; otherwise one further down
                  stretches the page and it scrolls into blank space on tablets. */}
              <div className="relative min-w-0 space-y-4 overflow-y-auto overscroll-contain pb-6">
                <MealWeekView
                  recipes={mealPlanData.recipes}
                  plannedMeals={mealPlanData.plannedMeals}
                  loading={mealPlanData.loading}
                  nutritionTargets={nutritionTargets}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  defaultServings={defaultServings}
                  perPersonNutrition={isSharedHousehold}
                  autoPlanSettings={autoPlanSettings}
                />
              </div>
              <aside
                aria-label={panelHeading.title}
                className="flex min-h-0 min-w-0 flex-col gap-3 rounded-t-[22px] bg-white px-4 pt-4 ring-1 ring-brand-card-border"
              >
                <div className="flex shrink-0 items-baseline gap-2.5">
                  <h2 className="shrink-0 whitespace-nowrap font-heading text-xl font-extrabold text-brand-ink">{panelHeading.title}</h2>
                  <p className="min-w-0 truncate text-[13px] text-brand-secondary">{panelHeading.subtitle}</p>
                </div>
                <div className="relative -mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
                  {panelTab === "shopping" ? (
                    <ShoppingList
                      key={selectedWeek.weekKey}
                      items={shoppingListItems}
                      pantryStaples={pantryStaples}
                      store={shoppingStore}
                      recipes={shoppingRecipes}
                      onToggleRecipe={toggleShoppingRecipe}
                      extras={shoppingExtras}
                      onRemoveExtra={removeShoppingExtra}
                    />
                  ) : (
                    <RecipeLibrary tab={panelTab} />
                  )}
                </div>
              </aside>
            </div>

            {/* Mobile layout: single active tab, switched via the bottom nav */}
            <Entrance key={mobileTab} className="space-y-4 lg:hidden" animation="animate-rise">
              {mobileTab === "plan" && (
                <MealWeekView
                  recipes={mealPlanData.recipes}
                  plannedMeals={mealPlanData.plannedMeals}
                  loading={mealPlanData.loading}
                  nutritionTargets={nutritionTargets}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  defaultServings={defaultServings}
                  perPersonNutrition={isSharedHousehold}
                  autoPlanSettings={autoPlanSettings}
                />
              )}
              {mobileTab === "shopping" && (
                <>
                  <WeekSwitcher />
                  <ShoppingList
                    key={selectedWeek.weekKey}
                    items={shoppingListItems}
                    pantryStaples={pantryStaples}
                    store={shoppingStore}
                    recipes={shoppingRecipes}
                    onToggleRecipe={toggleShoppingRecipe}
                    extras={shoppingExtras}
                    onRemoveExtra={removeShoppingExtra}
                  />
                </>
              )}
              {mobileTab === "recipes" && <RecipeLibrary />}
            </Entrance>
          </main>
        </div>

        <MobileTabBar
          activeTab={mobileTab}
          onTabChange={setMobileTab}
          feedbackOpen={feedbackContext !== null}
          onFeedback={() => toggleFeedback()}
        />
      </div>

      {stack.map((entry) =>
        inPanel(entry) ? null : (
          <Entrance
            key={entry.key}
            className={cn(entry !== topEntry && "hidden")}
            animation="animate-screen-in"
          >
            {renderScreen(entry.screen)}
          </Entrance>
        ),
      )}

      {panelEntries.length > 0 && (
        <SidePanel open={panelOpen} label={topEntry?.screen.kind === "week-suggestion" ? "Wochenvorschlag" : "Rezept"} onClose={closeScreen}>
          {panelEntries.map((entry, index) => (
            <Entrance
              key={entry.key}
              className={cn(entry !== topEntry && "hidden")}
              // The panel slides in itself; only screens opened inside it move.
              animation={index === 0 ? "" : "animate-screen-in"}
            >
              {renderScreen(entry.screen)}
            </Entrance>
          ))}
        </SidePanel>
      )}

      {feedbackContext !== null && (
        <FeedbackPopover context={feedbackContext} onClose={() => setFeedbackContext(null)} />
      )}
    </>
  );
}

function Entrance({
  animation,
  className,
  children,
}: {
  animation: string;
  className?: string;
  children: React.ReactNode;
}) {
  const { entering, onAnimationEnd } = useEntrance();

  return (
    <div className={cn(entering && animation, className)} onAnimationEnd={onAnimationEnd}>
      {children}
    </div>
  );
}
