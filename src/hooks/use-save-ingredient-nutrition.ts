"use client";

import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase/client";
import { queryKeys, useUserId, type RecipesData } from "@/hooks/use-planner-data";
import { parseRecipeBalance } from "@/lib/balance";
import { withDatabaseTotals } from "@/lib/nutrition-foods";
import { parseRecipeDetails, type IngredientInfo } from "@/lib/recipe-details";
import type { Recipe } from "@/types/database";

/**
 * Saves a changed food, amount or own values for one ingredient of an own recipe,
 * with the recipe's calories and macros summed again. Shows at once; a failed
 * write puts the old values back.
 */
export function useSaveIngredientNutrition() {
  const queryClient = useQueryClient();
  const userId = useUserId();

  return async (recipe: Recipe, index: number, info: IngredientInfo) => {
    const details = parseRecipeDetails(recipe.details);
    if (!userId || !details || !details.ingredients[index]) return;

    const ingredients = details.ingredients.map((entry, i) => (i === index ? info : entry));
    const next = withDatabaseTotals({
      calories: recipe.calories,
      protein: recipe.protein,
      carbs: recipe.carbs,
      fats: recipe.fats,
      serving_size: recipe.serving_size > 0 ? recipe.serving_size : 1,
      details: { ...details, ingredients },
      balance: parseRecipeBalance(recipe.balance),
    });
    const patch = {
      calories: next.calories,
      protein: next.protein,
      carbs: next.carbs,
      fats: next.fats,
      details: next.details,
      ...(next.balance && { balance: next.balance }),
    };

    const key = queryKeys.recipes(userId);
    const setRecipe = (values: Partial<Recipe>) =>
      queryClient.setQueryData<RecipesData>(key, (data) =>
        data
          ? { ...data, recipes: data.recipes.map((entry) => (entry.id === recipe.id ? { ...entry, ...values } : entry)) }
          : data,
      );
    const previous: Partial<Recipe> = {
      calories: recipe.calories,
      protein: recipe.protein,
      carbs: recipe.carbs,
      fats: recipe.fats,
      details: recipe.details,
      balance: recipe.balance,
    };

    setRecipe(patch as Partial<Recipe>);
    const { error } = await createClient()
      .from("recipes")
      .update(patch as never)
      .eq("id", recipe.id)
      .eq("user_id", userId);

    if (error) {
      setRecipe(previous);
      console.error(error);
      toast.error("Speichern fehlgeschlagen");
    }
  };
}
