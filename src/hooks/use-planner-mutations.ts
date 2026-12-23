"use client";

import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { deleteRecipe } from "@/lib/recipes";
import { findOwnCopy, forgetSavedCopies, saveSharedRecipeCopy, type SharedRecipe } from "@/lib/recipe-sharing";
import { showUndoToast } from "@/lib/undo-toast";
import type { MealType, PlannedMeal, Recipe } from "@/types/database";
import {
  fetchWeek,
  isPendingId,
  mealsAwaitingRemoval,
  PENDING_ID_PREFIX,
  queryKeys,
  useHouseholdsQuery,
  useUserId,
  useWeekScope,
  type RecipesData,
  type WeekData,
} from "./use-planner-data";
import { detachRecipe, getMealRecipe } from "@/lib/planned-meal";

export type AddMealInput = {
  // Null for a meal without a recipe, which then needs a label (migration 020).
  recipeId: string | null;
  label?: string;
  calories?: number | null;
  dayIndex: number;
  mealType: MealType;
  servingSize: number;
  // A fixed slot holds one meal; the meal already in it is replaced.
  replaceMealId?: string;
};

async function findMealPlanId(userId: string, householdId: string | null, weekStart: string) {
  const query = createClient().from("meal_plans").select("id").eq("week_start_date", weekStart);
  const { data, error } = await (householdId ? query.eq("household_id", householdId) : query.eq("user_id", userId))
    .maybeSingle<{ id: string }>();

  if (error) throw error;
  return data?.id ?? null;
}

/**
 * The week's plan in the household (or the user's own plan before migration 030),
 * created on first use.
 */
async function getOrCreateMealPlanId(userId: string, householdId: string | null, weekStart: string): Promise<string> {
  const existing = await findMealPlanId(userId, householdId, weekStart);
  if (existing) return existing;

  const { data: created, error: createError } = await createClient()
    .from("meal_plans")
    .insert({ user_id: userId, week_start_date: weekStart, ...(householdId && { household_id: householdId }) })
    .select("id")
    .single<{ id: string }>();

  // Another member created the same week at the same moment.
  if (createError?.code === "23505") {
    const raced = await findMealPlanId(userId, householdId, weekStart);
    if (raced) return raced;
  }

  if (createError || !created) throw createError ?? new Error("Plan not created");
  return created.id;
}

/**
 * Adds a meal to the selected week's plan. It appears immediately; the day totals and
 * shopping list update with it while the server write runs in the background.
 */
export function useAddMeal() {
  const queryClient = useQueryClient();
  const { userId, householdId, weekStart, queryKey: weekKey } = useWeekScope();

  const mutation = useMutation({
    mutationFn: async (input: AddMealInput & { pendingId: string }) => {
      if (!userId) throw new Error("Not signed in");

      const supabase = createClient();
      const mealPlanId =
        queryClient.getQueryData<WeekData>(weekKey)?.mealPlanId ??
        (await getOrCreateMealPlanId(userId, householdId, weekStart));

      if (input.replaceMealId && !isPendingId(input.replaceMealId)) {
        const { error } = await supabase
          .from("planned_meals")
          .delete()
          .eq("id", input.replaceMealId);
        if (error) throw error;
      }

      const { data, error } = await supabase
        .from("planned_meals")
        .insert({
          meal_plan_id: mealPlanId,
          recipe_id: input.recipeId,
          day_of_week: input.dayIndex,
          meal_type: input.mealType,
          serving_size: input.servingSize,
          // Only sent when used, so recipes still plan before migration 020 has run.
          ...(input.recipeId === null && { label: input.label, calories: input.calories ?? null }),
        })
        .select("*")
        .single<PlannedMeal>();

      if (error || !data) throw error ?? new Error("Meal not added");
      return data;
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: weekKey });
      const previous = queryClient.getQueryData<WeekData>(weekKey);
      const now = new Date().toISOString();

      const pendingMeal: PlannedMeal = {
        id: input.pendingId,
        meal_plan_id: previous?.mealPlanId ?? "",
        recipe_id: input.recipeId,
        day_of_week: input.dayIndex,
        meal_type: input.mealType,
        serving_size: input.servingSize,
        label: input.label ?? null,
        calories: input.calories ?? null,
        created_at: now,
        updated_at: now,
      } as PlannedMeal;

      queryClient.setQueryData<WeekData>(weekKey, (current) => ({
        mealPlanId: current?.mealPlanId ?? null,
        meals: [
          ...(current?.meals ?? []).filter((meal) => meal.id !== input.replaceMealId),
          pendingMeal,
        ],
      }));

      return { previous };
    },
    onSuccess: (savedMeal, input) => {
      queryClient.setQueryData<WeekData>(weekKey, (current) => ({
        mealPlanId: savedMeal.meal_plan_id,
        meals: (current?.meals ?? []).map((meal) =>
          meal.id === input.pendingId ? savedMeal : meal,
        ),
      }));
    },
    onError: (error, input, context) => {
      console.error(error);
      if (context?.previous) {
        queryClient.setQueryData(weekKey, context.previous);
      }
      // Missing column (42703) or recipe_id still required (23502).
      const code = (error as { code?: string } | null)?.code;
      if (input.recipeId === null && (code === "42703" || code === "23502")) {
        toast("Auswärts essen braucht noch ein kleines Datenbank-Update (Migration 020).");
        return;
      }
      toast.error("Hinzufügen fehlgeschlagen");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: weekKey }),
  });

  return useCallback(
    (input: AddMealInput) =>
      mutation.mutate({ ...input, pendingId: `${PENDING_ID_PREFIX}${crypto.randomUUID()}` }),
    [mutation],
  );
}

export type WeekPlanMeal = {
  dayIndex: number;
  mealType: MealType;
  // The user's or a household member's recipe, or one from "Entdecken" to copy first.
  recipe: { id: string } | { shared: SharedRecipe };
};

/**
 * Plans an accepted week suggestion in one go, with undo. Meals someone planned
 * in the meantime stay: their slots are looked up again first. Resolves with
 * the number of meals added.
 */
export function useApplyWeekPlan() {
  const queryClient = useQueryClient();
  const { userId, householdId, weekStart, queryKey: weekKey } = useWeekScope();
  const recipesKey = queryKeys.recipes(userId ?? "");
  const historyKey = queryKeys.planHistory(userId ?? "", householdId ?? "own");

  const undo = async (meals: PlannedMeal[], copies: Recipe[]) => {
    const ids = meals.map((meal) => meal.id);
    ids.forEach((id) => mealsAwaitingRemoval.add(id));
    queryClient.setQueryData<WeekData>(weekKey, (current) => ({
      mealPlanId: current?.mealPlanId ?? null,
      meals: (current?.meals ?? []).filter((meal) => !ids.includes(meal.id)),
    }));

    try {
      const { error } = await createClient().from("planned_meals").delete().in("id", ids);
      if (error) throw error;
      // The copies were only made for this plan.
      for (const copy of copies) await deleteRecipe(copy);
      forgetSavedCopies(copies.map((copy) => copy.id));
    } catch (error) {
      console.error(error);
      toast.error("Rückgängig machen fehlgeschlagen");
    } finally {
      ids.forEach((id) => mealsAwaitingRemoval.delete(id));
      void queryClient.invalidateQueries({ queryKey: weekKey });
      void queryClient.invalidateQueries({ queryKey: historyKey });
      if (copies.length > 0) void queryClient.invalidateQueries({ queryKey: recipesKey });
    }
  };

  return useMutation({
    // Offline it should fail right away instead of waiting with a spinner.
    networkMode: "always",
    mutationFn: async ({ meals, servingSize }: { meals: WeekPlanMeal[]; servingSize: number }) => {
      if (!userId) throw new Error("Not signed in");

      const week = await fetchWeek(userId, householdId, weekStart);
      const open = meals.filter(
        (meal) => !week.meals.some((entry) => entry.day_of_week === meal.dayIndex && entry.meal_type === meal.mealType),
      );
      if (open.length === 0) return { added: [], copies: [] };

      // Copies come first and stay remembered, so trying again after an error
      // neither plans half a week nor copies a recipe twice.
      const copies: Recipe[] = [];
      const copyIds = new Map<string, string>();
      const ownRecipes = queryClient.getQueryData<RecipesData>(recipesKey)?.recipes ?? [];
      for (const { recipe } of open) {
        if (!("shared" in recipe) || copyIds.has(recipe.shared.id)) continue;
        const existing = findOwnCopy(recipe.shared, ownRecipes);
        const copy = existing ?? (await saveSharedRecipeCopy(recipe.shared));
        if (!existing) copies.push(copy);
        copyIds.set(recipe.shared.id, copy.id);
      }

      const mealPlanId = week.mealPlanId ?? (await getOrCreateMealPlanId(userId, householdId, weekStart));
      const { data, error } = await createClient()
        .from("planned_meals")
        .insert(
          open.map(({ dayIndex, mealType, recipe }) => ({
            meal_plan_id: mealPlanId,
            recipe_id: "shared" in recipe ? copyIds.get(recipe.shared.id)! : recipe.id,
            day_of_week: dayIndex,
            meal_type: mealType,
            serving_size: servingSize,
          })),
        )
        .select("*")
        .returns<PlannedMeal[]>();
      if (error || !data) throw error ?? new Error("Meals not added");

      // The plan shows the copies right away, so they have to be in the list.
      if (copies.length > 0) await queryClient.refetchQueries({ queryKey: recipesKey });
      queryClient.setQueryData<WeekData>(weekKey, { mealPlanId, meals: [...week.meals, ...data] });
      return { added: data, copies };
    },
    onSuccess: ({ added, copies }) => {
      if (added.length === 0) {
        toast("Diese Mahlzeiten sind inzwischen schon geplant.");
        return;
      }
      showUndoToast({
        message: added.length === 1 ? "1 Mahlzeit eingeplant" : `${added.length} Mahlzeiten eingeplant`,
        onUndo: () => void undo(added, copies),
        onCommit: () => {},
      });
    },
    onError: (error) => {
      console.error(error);
      toast.error(navigator.onLine ? "Übernehmen fehlgeschlagen" : "Dafür brauchst du kurz Internet");
      // Copies made before the error are in the user's recipes now.
      void queryClient.invalidateQueries({ queryKey: recipesKey });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: weekKey });
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
  });
}

/**
 * Changes how many portions a planned meal has. The week (and with it the day
 * totals and the shopping list) shows the new count immediately.
 */
export function useUpdateMealServings() {
  const queryClient = useQueryClient();
  const { queryKey: weekKey } = useWeekScope();

  const mutation = useMutation({
    mutationFn: async ({ mealId, servingSize }: { mealId: string; servingSize: number }) => {
      const { error } = await createClient()
        .from("planned_meals")
        .update({ serving_size: servingSize })
        .eq("id", mealId);
      if (error) throw error;
    },
    onMutate: async ({ mealId, servingSize }) => {
      await queryClient.cancelQueries({ queryKey: weekKey });
      const previous = queryClient.getQueryData<WeekData>(weekKey);
      queryClient.setQueryData<WeekData>(weekKey, (current) =>
        current
          ? {
              ...current,
              meals: current.meals.map((meal) =>
                meal.id === mealId ? { ...meal, serving_size: servingSize } : meal,
              ),
            }
          : current,
      );
      return { previous };
    },
    onSuccess: (_data, { servingSize }) => {
      toast.success(`Im Plan auf ${servingSize.toLocaleString("de-DE")} Portionen geändert`);
    },
    onError: (error, _input, context) => {
      console.error(error);
      if (context?.previous) queryClient.setQueryData(weekKey, context.previous);
      toast.error("Ändern fehlgeschlagen");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: weekKey }),
  });

  return useCallback(
    (mealId: string, servingSize: number) => {
      // Still being saved: there is no server row to change yet.
      if (isPendingId(mealId)) return;
      mutation.mutate({ mealId, servingSize });
    },
    [mutation],
  );
}

/**
 * Removes a meal right away and offers undo; the delete is sent once the undo
 * window has passed.
 */
export function useRemoveMeal(recipesById: Map<string, Recipe>) {
  const queryClient = useQueryClient();
  const { queryKey: weekKey } = useWeekScope();

  const deleteMutation = useMutation({
    mutationFn: async (mealId: string) => {
      const { error } = await createClient().from("planned_meals").delete().eq("id", mealId);
      if (error) throw error;
    },
    onError: (error) => {
      console.error(error);
      toast.error("Entfernen fehlgeschlagen");
    },
    onSettled: (_data, _error, mealId) => {
      mealsAwaitingRemoval.delete(mealId);
      return queryClient.invalidateQueries({ queryKey: weekKey });
    },
  });

  return useCallback(
    (meal: PlannedMeal) => {
      // Still being saved: there is no server row to delete yet.
      if (isPendingId(meal.id)) return;

      const hide = (current?: WeekData) => ({
        mealPlanId: current?.mealPlanId ?? null,
        meals: (current?.meals ?? []).filter((entry) => entry.id !== meal.id),
      });

      mealsAwaitingRemoval.add(meal.id);
      queryClient.setQueryData<WeekData>(weekKey, hide);
      const recipeName = getMealRecipe(meal, recipesById)?.recipe.name;

      showUndoToast({
        message: recipeName ? `„${recipeName}“ entfernt` : "Mahlzeit entfernt",
        onUndo: () => {
          mealsAwaitingRemoval.delete(meal.id);
          queryClient.setQueryData<WeekData>(weekKey, (current) => ({
            mealPlanId: current?.mealPlanId ?? null,
            meals: [...(current?.meals ?? []), meal],
          }));
        },
        onCommit: () => deleteMutation.mutate(meal.id),
      });
    },
    [queryClient, weekKey, recipesById, deleteMutation],
  );
}

/**
 * Deletes a recipe right away (from the library and the week) with undo.
 */
export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  // Since migration 030 planned meals keep the deleted recipe's name and calories.
  const { data: households } = useHouseholdsQuery();
  const mealsStay = households?.ready === true;
  const recipesKey = queryKeys.recipes(userId ?? "");
  // Every cached week: the recipe can be planned in any of them.
  const weeksKey = queryKeys.allWeeks(userId ?? "");

  const deleteMutation = useMutation({
    mutationFn: (recipe: Recipe) => deleteRecipe(recipe),
    onError: (error) => {
      console.error(error);
      toast.error("Löschen fehlgeschlagen");
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: recipesKey }),
        queryClient.invalidateQueries({ queryKey: weeksKey }),
      ]),
  });

  return useCallback(
    (recipe: Recipe) => {
      const previousRecipes = queryClient.getQueryData<RecipesData>(recipesKey);
      const previousWeeks = queryClient.getQueriesData<WeekData>({ queryKey: weeksKey });

      queryClient.setQueryData<RecipesData>(recipesKey, (current) =>
        current
          ? { ...current, recipes: current.recipes.filter((entry) => entry.id !== recipe.id) }
          : current,
      );
      // The database turns its planned meals into meals without a recipe (or,
      // before migration 030, deletes them); the cache does the same right away.
      queryClient.setQueriesData<WeekData>({ queryKey: weeksKey }, (current) =>
        current
          ? {
              ...current,
              meals: mealsStay
                ? current.meals.map((meal) => (meal.recipe_id === recipe.id ? detachRecipe(meal, recipe) : meal))
                : current.meals.filter((meal) => meal.recipe_id !== recipe.id),
            }
          : current,
      );

      showUndoToast({
        message: `„${recipe.name}“ gelöscht`,
        onUndo: () => {
          queryClient.setQueryData(recipesKey, previousRecipes);
          for (const [key, week] of previousWeeks) queryClient.setQueryData(key, week);
        },
        onCommit: () => deleteMutation.mutate(recipe),
      });
    },
    [queryClient, recipesKey, weeksKey, deleteMutation, mealsStay],
  );
}
