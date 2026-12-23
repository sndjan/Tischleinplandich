import { describe, expect, it } from "vitest";
import {
  createWeekPlan,
  DEFAULT_AUTO_PLAN_SETTINGS,
  describePick,
  getAlternatives,
  getOpenSlots,
  parseAutoPlanSettings,
  replacePick,
  suitableMeals,
  toPlanCandidate,
  weeksSincePlanned,
  type PlanCandidate,
  type PlanContext,
  type PlanPick,
} from "@/lib/auto-plan";

const candidate = (id: string, overrides: Partial<PlanCandidate> = {}): PlanCandidate => ({
  id,
  shared: false,
  minutes: 20,
  meals: ["lunch", "dinner"],
  protein: null,
  base: null,
  rating: null,
  weeksAgo: null,
  leftovers: false,
  fresh: [],
  calories: 600,
  proteinGrams: 25,
  ...overrides,
});

const context = (candidates: PlanCandidate[], overrides: Partial<PlanContext> = {}): PlanContext => ({
  candidates,
  settings: DEFAULT_AUTO_PLAN_SETTINGS,
  planned: [],
  plannedNutrition: [],
  targets: { calories: null, protein: null },
  ...overrides,
});

const settings = (overrides: Partial<PlanContext["settings"]>) => ({ ...DEFAULT_AUTO_PLAN_SETTINGS, ...overrides });
const dinners = settings({ meals: ["dinner"] });
const many = (count: number, overrides?: Partial<PlanCandidate>) =>
  Array.from({ length: count }, (_, index) => candidate(`r${index}`, overrides));

// Same sequence on every run.
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const plan = (ctx: PlanContext, seed = 1) => createWeekPlan(getOpenSlots(ctx.settings, ctx.planned, null), ctx, seeded(seed));
const at = (picks: PlanPick[], day: number, meal: string) => picks.find((pick) => pick.day === day && pick.meal === meal)!;

describe("parseAutoPlanSettings", () => {
  it("keeps valid values and replaces broken ones", () => {
    expect(parseAutoPlanSettings(null)).toEqual(DEFAULT_AUTO_PLAN_SETTINGS);
    expect(
      parseAutoPlanSettings({ focus: "goals", meals: ["dinner", "x"], days: [], maxMinutes: null, leftovers: false }),
    ).toEqual({ ...DEFAULT_AUTO_PLAN_SETTINGS, focus: "goals", meals: ["dinner"], maxMinutes: null, leftovers: false });
    expect(parseAutoPlanSettings({ focus: "x", maxMinutes: 7 })).toEqual(DEFAULT_AUTO_PLAN_SETTINGS);
  });
});

describe("suitableMeals", () => {
  const meals = (name: string, tags: string[] = [], details: unknown = null) =>
    suitableMeals({ name, details: details as never }, tags);

  it("trusts the details from the import", () => {
    expect(meals("Hummus", ["Frühstück"], { meal_types: ["snack", "lunch"] })).toEqual(["snack", "lunch"]);
  });

  it("falls back to tags and names, then to main dish", () => {
    expect(meals("Overnight Oats")).toEqual(["breakfast"]);
    expect(meals("Mousse au Chocolat", ["dessert"])).toEqual(["snack"]);
    expect(meals("Clear Apple Shake")).toEqual(["snack"]);
    expect(meals("Apfelkuchen")).toEqual(["snack"]);
    expect(meals("Zwiebelkuchen")).toEqual(["lunch", "dinner"]);
    expect(meals("Süßkartoffel mit Feta", ["healthy"])).toEqual(["lunch", "dinner"]);
  });
});

describe("toPlanCandidate", () => {
  it("reads time, base and fresh ingredients without details", () => {
    const ingredient = { nova: 1, whole_grain: false, plant: null };
    const result = toPlanCandidate(
      {
        id: "a",
        name: "Lachs mit Kartoffeln",
        prep_time: "35 Min.",
        calories: 500,
        protein: 30,
        rating: 4,
        details: null,
        balance: {
          version: 1,
          fingerprint: "",
          energy_kcal: 500,
          fiber_g: 5,
          added_sugar_g: 0,
          saturated_fat_g: 3,
          salt_g: 1,
          ingredients: [
            { ...ingredient, name: "Lachs", grams: 120, group: "fish" },
            { ...ingredient, name: "Dill", grams: 5, group: "vegetables" },
            { ...ingredient, name: "Zwiebel", grams: 40, group: "vegetables" },
          ],
        },
      },
      [],
      2,
    );
    expect(result).toMatchObject({ minutes: 35, protein: "fish", base: "potato", fresh: ["lachs", "dill"], weeksAgo: 2 });
  });
});

describe("weeksSincePlanned", () => {
  it("takes the closest earlier week and treats the coming ones as recent", () => {
    const result = weeksSincePlanned(
      [
        { weekStart: "2026-11-29", recipeIds: ["a"] },
        { weekStart: "2026-12-20", recipeIds: ["a", "b"] },
        { weekStart: "2026-12-27", recipeIds: ["same"] },
        { weekStart: "2027-01-03", recipeIds: ["next"] },
        { weekStart: "2026-11-15", recipeIds: ["c"] },
      ],
      "2026-12-27",
    );
    expect(Object.fromEntries(result)).toEqual({ a: 1, b: 1, next: 1, c: 6 });
  });
});

describe("getOpenSlots", () => {
  it("leaves out planned meals and meals that are over", () => {
    const planned = [{ day_of_week: 3, meal_type: "dinner" as const, recipe_id: null }];
    const slots = getOpenSlots(settings({ days: [1, 2, 3] }), planned, { day: 2, hour: 15 });
    expect(slots).toEqual([
      { day: 2, meal: "dinner" },
      { day: 3, meal: "lunch" },
    ]);
  });
});

describe("createWeekPlan", () => {
  it("cooks every main dish once while there are enough recipes", () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const ids = plan(context(many(20)), seed).map((pick) => pick.recipeId);
      expect(new Set(ids).size).toBe(14);
    }
  });

  it("keeps to the cooking time from Monday to Friday", () => {
    const picks = plan(context([...many(6), ...many(4, { minutes: 90, rating: 5 }).map((r) => ({ ...r, id: `slow-${r.id}` }))], { settings: dinners }));
    for (const pick of picks.filter((entry) => entry.day < 5)) expect(pick.recipeId).not.toMatch(/^slow/);
  });

  it("avoids the same protein two evenings in a row", () => {
    const candidates = [...many(4, { protein: "meat" }), ...many(6).map((r) => ({ ...r, id: `veg-${r.id}` }))];
    const picks = plan(context(candidates, { settings: dinners }));
    const meat = picks.filter((pick) => pick.recipeId?.startsWith("r")).map((pick) => pick.day);
    expect(meat.some((day) => meat.includes(day + 1))).toBe(false);
  });

  it("prefers what was not planned for a while", () => {
    const picks = plan(context([...many(7), ...many(7, { weeksAgo: 1 }).map((r) => ({ ...r, id: `recent-${r.id}` }))], { settings: dinners }));
    expect(picks.some((pick) => pick.recipeId?.startsWith("recent"))).toBe(false);
  });

  it("uses leftovers for at most three lunches", () => {
    const ctx = context(many(20, { leftovers: true }));
    const picks = plan(ctx);
    const lunches = picks.filter((pick) => pick.leftoverOf !== null);
    expect(lunches).toHaveLength(3);
    for (const lunch of lunches) expect(lunch.recipeId).toBe(at(picks, lunch.day - 1, "dinner").recipeId);
    expect(describePick(lunches[0], picks, ctx)).toBe(`Reste vom Montag`);
  });

  it("fills gaps with shared recipes before repeating own ones", () => {
    const shared = many(10, { shared: true, rating: null }).map((r) => ({ ...r, id: `shared-${r.id}` }));
    const picks = plan(context([...many(4, { weeksAgo: 1 }), ...shared], { settings: dinners }));
    expect(picks.filter((pick) => pick.recipeId?.startsWith("shared"))).toHaveLength(3);
  });

  it("repeats at most once and never next to each other, then leaves meals empty", () => {
    const picks = plan(context(many(2), { settings: dinners }));
    expect(picks.filter((pick) => pick.recipeId)).toHaveLength(4);
    for (const pick of picks) {
      if (pick.recipeId) expect(at(picks, pick.day + 1, "dinner")?.recipeId).not.toBe(pick.recipeId);
    }
    expect(plan(context([], { settings: dinners })).every((pick) => pick.recipeId === null)).toBe(true);
  });

  it("lets breakfast repeat", () => {
    const ctx = context(many(2, { meals: ["breakfast"] }), { settings: settings({ meals: ["breakfast"] }) });
    expect(plan(ctx).every((pick) => pick.recipeId !== null)).toBe(true);
  });
});

describe("focus", () => {
  const targets = { calories: 2000, protein: 100 };
  const light = many(7, { calories: 250, proteinGrams: 8 }).map((r) => ({ ...r, id: `light-${r.id}` }));
  const right = many(7, { calories: 700, proteinGrams: 35, weeksAgo: 1 }).map((r) => ({ ...r, id: `right-${r.id}` }));

  it("goals: picks what fits the day, even if it was planned recently", () => {
    const count = (focus: "variety" | "goals") =>
      plan(context([...light, ...right], { settings: { ...dinners, focus }, targets })).filter((pick) =>
        pick.recipeId?.startsWith("right"),
      ).length;
    expect(count("goals")).toBe(7);
    expect(count("variety")).toBeLessThan(3);
  });

  it("goals: aims for what the day still needs", () => {
    const ctx = context([candidate("small", { calories: 400 }), candidate("big", { calories: 1000 })], {
      settings: { ...dinners, focus: "goals", days: [0] },
      targets: { calories: 2000, protein: null },
      planned: (["breakfast", "lunch", "snack"] as const).map((meal_type) => ({ day_of_week: 0, meal_type, recipe_id: null })),
      plannedNutrition: [{ calories: 1600, protein: 0 }],
    });
    expect(plan(ctx)[0].recipeId).toBe("small");
  });

  it("shopping: picks dishes that share fresh ingredients", () => {
    const sharing = many(7, { fresh: ["spinat", "feta"], weeksAgo: 3 }).map((r) => ({ ...r, id: `share-${r.id}` }));
    const ctx = context([...many(7), ...sharing], { settings: { ...dinners, focus: "shopping" } });
    const picks = plan(ctx, 3);
    const variety = plan({ ...ctx, settings: dinners }, 3);
    const count = (list: PlanPick[]) => list.filter((pick) => pick.recipeId?.startsWith("share")).length;
    expect(count(picks)).toBeGreaterThan(count(variety));
    const pick = picks.find((entry) => entry.recipeId?.startsWith("share"))!;
    expect(describePick(pick, picks, ctx)).toMatch(/^20 Min\. · Spinat auch am /);
  });
});

describe("swapping", () => {
  it("shows every other recipe once before starting over", () => {
    const ctx = context(many(4), { settings: { ...dinners, days: [0] } });
    let picks = plan(ctx);
    const seen = new Set([picks[0].recipeId]);
    for (let index = 0; index < 3; index += 1) {
      picks = replacePick(picks, picks[0], getAlternatives(picks[0], picks, ctx)[0], ctx);
      seen.add(picks[0].recipeId);
    }
    expect(seen.size).toBe(4);
    expect(getAlternatives(picks[0], picks, ctx)).toHaveLength(3);
  });

  it("keeps leftover lunches in step with their dinner", () => {
    const ctx = context([
      candidate("stew", { leftovers: true }),
      candidate("curry", { leftovers: true }),
      candidate("salad"),
      candidate("soup"),
    ]);
    const start: PlanPick[] = [
      { day: 0, meal: "dinner", recipeId: "stew", leftoverOf: null, seen: [] },
      { day: 1, meal: "lunch", recipeId: "stew", leftoverOf: 0, seen: [] },
    ];
    expect(at(replacePick(start, start[0], "curry", ctx), 1, "lunch")).toMatchObject({ recipeId: "curry", leftoverOf: 0 });

    const lunch = at(replacePick(start, start[0], "salad", ctx), 1, "lunch");
    expect(lunch.leftoverOf).toBeNull();
    expect(lunch.recipeId).not.toBe("salad");

    expect(at(replacePick(start, start[0], null, ctx), 1, "lunch").leftoverOf).toBeNull();
  });
});
