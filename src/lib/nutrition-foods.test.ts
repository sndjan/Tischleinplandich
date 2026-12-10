import { describe, expect, it } from "vitest";
import {
  formatShare,
  nutritionCoverage,
  nutritionForGrams,
  parseGrams,
  withDatabaseTotals,
  withFood,
  withOwnValues,
} from "@/lib/nutrition-foods";
import { emptyRecipeDetails, parseRecipeDetails, type FoodRef, type IngredientInfo } from "@/lib/recipe-details";

const onion: FoodRef = { code: "G480100", name: "Zwiebel, roh", kcal: 28, protein: 1.2, carbs: 4.9, fat: 0.2 };
const lentils: FoodRef = { code: "H110100", name: "Linsen, rot, getrocknet", kcal: 339, protein: 24, carbs: 49, fat: 1.5 };

const info = (patch: Partial<IngredientInfo> = {}): IngredientInfo => ({
  base_name: "",
  section: "other",
  pantry: false,
  perishable: false,
  kcal: null,
  protein: null,
  carbs: null,
  fat: null,
  grams: null,
  nutrition_source: null,
  food: null,
  suggestion: null,
  ...patch,
});

describe("nutritionForGrams", () => {
  it("scales the values per 100 g", () => {
    expect(nutritionForGrams(onion, 80)).toEqual({ kcal: 22.4, protein: 1, carbs: 3.9, fat: 0.2 });
  });

  it("keeps missing macros missing", () => {
    expect(nutritionForGrams({ ...onion, fat: null }, 100).fat).toBeNull();
  });
});

describe("withFood", () => {
  it("marks the ingredient as coming from the database and drops the suggestion", () => {
    const result = withFood(info({ kcal: 50, nutrition_source: "ai", suggestion: onion }), onion, 80);
    expect(result).toMatchObject({ kcal: 22.4, grams: 80, nutrition_source: "db", food: onion, suggestion: null });
  });
});

describe("nutritionCoverage", () => {
  it("weighs the share by energy and ignores lines without energy", () => {
    const coverage = nutritionCoverage([
      withFood(info(), lentils, 200),
      info({ kcal: 37, nutrition_source: "ai" }),
      info({ kcal: 0 }),
    ]);
    expect(coverage).toMatchObject({ counted: 2, fromDatabase: 1, estimated: 1 });
    expect(coverage!.share).toBeCloseTo(678 / 715);
  });

  it("does not count own values as estimated", () => {
    const coverage = nutritionCoverage([withOwnValues(info(), { kcal: 100, protein: 1, carbs: 1, fat: 1 })]);
    expect(coverage).toMatchObject({ counted: 1, fromDatabase: 0, estimated: 0, share: 0 });
  });

  it("is null without energy", () => {
    expect(nutritionCoverage([info({ kcal: 0 })])).toBeNull();
  });
});

describe("formatShare", () => {
  it("never shows 100 % while something is estimated", () => {
    expect(formatShare({ counted: 2, fromDatabase: 1, estimated: 1, share: 0.998 })).toBe("99 %");
    expect(formatShare({ counted: 1, fromDatabase: 1, estimated: 0, share: 1 })).toBe("100 %");
  });
});

describe("withDatabaseTotals", () => {
  const recipe = (ingredients: IngredientInfo[]) => ({
    calories: 500,
    protein: 10,
    carbs: 10,
    fats: 10,
    serving_size: 2,
    details: { ...emptyRecipeDetails(), ingredients },
    balance: null,
  });

  it("sums per portion once a database value is there", () => {
    const result = withDatabaseTotals(recipe([withFood(info(), lentils, 200), info({ kcal: 22, protein: 0, carbs: 0, fat: 0 })]));
    expect(result).toMatchObject({ calories: 350, protein: 24, carbs: 49, fats: 2 });
    expect(result.details?.nutrition_estimated).toBe(true);
  });

  it("leaves recipes without database values alone", () => {
    const original = recipe([info({ kcal: 300 })]);
    expect(withDatabaseTotals(original)).toBe(original);
  });
});

describe("parseRecipeDetails", () => {
  it("keeps food references and drops broken ones", () => {
    const details = parseRecipeDetails({
      ingredients: [
        { kcal: 22, grams: 80, nutrition_source: "db", food: onion },
        { kcal: 22, nutrition_source: "nonsense", food: { code: "" } },
      ],
    });
    expect(details?.ingredients[0]).toMatchObject({ grams: 80, nutrition_source: "db", food: onion });
    expect(details?.ingredients[1]).toMatchObject({ nutrition_source: null, food: null, suggestion: null });
  });
});

describe("parseGrams", () => {
  it("reads German decimals and rejects nonsense", () => {
    expect(parseGrams("12,5")).toBe(12.5);
    expect(parseGrams("0")).toBeNull();
    expect(parseGrams("abc")).toBeNull();
  });
});
