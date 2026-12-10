// Calories and macros from the nutrient database (BLS 4.0, migration 032):
// per-ingredient values from a food's values per 100 g, how much of a recipe's
// energy comes from the database, and the recipe totals that follow.

import type { RecipeBalance } from "@/lib/balance";
import {
  isNutritionPlausible,
  sumIngredientNutrition,
  type FoodRef,
  type IngredientInfo,
  type RecipeDetails,
} from "@/lib/recipe-details";

// Shown wherever database values are used; the BLS asks to be cited.
// CC BY 4.0 asks for the publisher, the license and a note when values were changed;
// we scale the per-100 g values to the amount in the recipe.
export const BLS_CITATION =
  "Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0";
export const BLS_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/deed.de";

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Values for an amount in grams from a food's values per 100 g.
 */
export function nutritionForGrams(food: FoodRef, grams: number) {
  const factor = Math.max(grams, 0) / 100;
  const value = (per100: number | null) => (per100 === null ? null : round1(per100 * factor));
  return {
    kcal: round1(food.kcal * factor),
    protein: value(food.protein),
    carbs: value(food.carbs),
    fat: value(food.fat),
  };
}

/**
 * The ingredient with its values taken from a database food.
 */
export function withFood(info: IngredientInfo, food: FoodRef, grams: number): IngredientInfo {
  return {
    ...info,
    ...nutritionForGrams(food, grams),
    grams,
    nutrition_source: "db",
    food,
    suggestion: null,
  };
}

/**
 * The ingredient with values the user entered for its whole amount.
 */
export function withOwnValues(
  info: IngredientInfo,
  values: { kcal: number; protein: number | null; carbs: number | null; fat: number | null },
): IngredientInfo {
  return { ...info, ...values, nutrition_source: "user", food: null, suggestion: null };
}

/**
 * Whether an ingredient counts for the calories at all; salt, water and spices
 * in small amounts have no energy and get no mark.
 */
export const hasEnergy = (info: IngredientInfo) => (info.kcal ?? 0) > 0;

export const isFromDatabase = (info: IngredientInfo) => info.nutrition_source === "db" && info.food !== null;

/**
 * An ingredient whose values are an AI estimate and that is worth checking.
 * Recipes from before the database count as estimated too.
 */
export const isEstimated = (info: IngredientInfo) =>
  hasEnergy(info) && !isFromDatabase(info) && info.nutrition_source !== "user";

export type NutritionCoverage = {
  // Ingredients with energy, and how many of them come from the database.
  counted: number;
  fromDatabase: number;
  estimated: number;
  // Share of the recipe's energy from the database (0–1).
  share: number;
};

/**
 * How much of a recipe's energy comes from the database. Null when no ingredient
 * has any energy (or there are no per-ingredient values).
 */
export function nutritionCoverage(ingredients: IngredientInfo[]): NutritionCoverage | null {
  const withEnergy = ingredients.filter(hasEnergy);
  const total = withEnergy.reduce((sum, info) => sum + (info.kcal ?? 0), 0);
  if (withEnergy.length === 0 || total <= 0) return null;

  const fromDatabase = withEnergy.filter(isFromDatabase);
  const databaseKcal = fromDatabase.reduce((sum, info) => sum + (info.kcal ?? 0), 0);

  return {
    counted: withEnergy.length,
    fromDatabase: fromDatabase.length,
    estimated: withEnergy.filter(isEstimated).length,
    share: databaseKcal / total,
  };
}

/**
 * "97 % aus der Datenbank" style percentage; never rounds up to 100 while
 * something is still estimated.
 */
export function formatShare(coverage: NutritionCoverage): string {
  const percent = Math.round(coverage.share * 100);
  return `${coverage.estimated > 0 ? Math.min(percent, 99) : percent} %`;
}

type NutritionFields = {
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
  serving_size: number;
  details: RecipeDetails | null;
  balance: RecipeBalance | null;
};

/**
 * Recipe totals per portion from its per-ingredient values, once any of them
 * comes from the database or the user. The "Ausgewogenheit" facts follow the new
 * energy. Otherwise the recipe is returned as it is, so values from the source
 * still win over pure AI estimates.
 */
export function withDatabaseTotals<T extends NutritionFields>(recipe: T): T {
  const details = recipe.details;
  if (!details || !details.ingredients.some((info) => isFromDatabase(info) || info.nutrition_source === "user")) {
    return recipe;
  }

  const summed = sumIngredientNutrition(details.ingredients, recipe.serving_size);
  if (!summed) return recipe;

  return {
    ...recipe,
    ...summed,
    details: {
      ...details,
      nutrition_estimated: true,
      nutrition_warning: !isNutritionPlausible(summed),
    },
    balance: recipe.balance ? { ...recipe.balance, energy_kcal: summed.calories } : recipe.balance,
  };
}

/**
 * Grams typed by the user ("80", "12,5"); null for anything that isn't a
 * sensible amount.
 */
export function parseGrams(value: string): number | null {
  const number = Number(value.trim().replace(",", "."));
  return Number.isFinite(number) && number > 0 && number <= 20_000 ? number : null;
}
