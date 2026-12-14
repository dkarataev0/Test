import { describe, expect, it } from "vitest";
import { buildIndex, levenshtein, normalize, search, stem } from "@/domain/search";
import { mulberry32, passesHardFilters, recommend, type Candidate, type UserContext } from "@/domain/recommend";
import { generateMenu } from "@/domain/menu";
import { aggregate } from "@/domain/shopping";

describe("search", () => {
  const idx = buildIndex([
    { id: 1, title: "Борщ с говядиной", ingredients: ["свёкла", "капуста", "говядина"], tags: ["суп"], category: "Супы" },
    { id: 2, title: "Сырники из творога", ingredients: ["творог", "яйцо", "мука"], tags: ["завтрак"], category: "Завтрак" },
    { id: 3, title: "Куриные котлеты", ingredients: ["курица", "лук"], tags: [], category: "Ужин" },
  ]);
  it("normalizes ё and case", () => expect(normalize("Свёкла!")).toBe("свекла"));
  it("stems Russian forms", () => {
    expect(stem("котлеты")).toBe(stem("котлета"));
    expect(stem("сырников")).toBe(stem("сырники"));
  });
  it("finds by word forms", () => expect(search(idx, "котлета")[0]?.id).toBe(3));
  it("finds by ingredient", () => expect(search(idx, "свекла")[0]?.id).toBe(1));
  it("tolerates typos", () => expect(search(idx, "сырнеки")[0]?.id).toBe(2));
  it("uses synonyms", () => expect(search(idx, "курятина", new Map([["курятина", ["курица"]]]))[0]?.id).toBe(3));
  it("requires all words", () => expect(search(idx, "борщ творог")).toHaveLength(0));
  it("levenshtein", () => expect(levenshtein("кот", "кит")).toBe(1));
});

const cand = (o: Partial<Candidate> & { id: number }): Candidate => ({
  category: "dinner", totalMinutes: 30, activeMinutes: 20, difficulty: 1, allergens: [], ingredientIds: [], equipment: ["stove"],
  isVegetarian: false, isVegan: false, containsPork: false, costPerPortion: 10000, tags: [], ...o,
});
const user = (o: Partial<UserContext> = {}): UserContext => ({
  allergens: [], diets: [], dislikedIngredients: [], equipment: null, favoriteCategories: [], maxCookMinutes: null, budgetPerPortion: null,
  modes: [], pantryIngredientIds: new Set(), favorites: new Set(), cookedDaysAgo: new Map(), shownRecently: [], dislikedRecipes: new Set(),
  recentRejections: [], ...o,
});

describe("recommender", () => {
  it("never returns recipes with user allergens", () => {
    const cs = [cand({ id: 1, allergens: ["nuts"] }), cand({ id: 2 })];
    const rnd = mulberry32(1);
    for (let i = 0; i < 200; i++) expect(recommend(cs, user({ allergens: ["nuts"] }), {}, rnd)?.id).toBe(2);
  });
  it("respects diets, disliked ingredients and equipment", () => {
    const u = user({ diets: ["vegetarian"], dislikedIngredients: [7], equipment: ["stove"] });
    expect(passesHardFilters(cand({ id: 1, isVegetarian: false }), u)).toBe(false);
    expect(passesHardFilters(cand({ id: 2, isVegetarian: true, ingredientIds: [7] }), u)).toBe(false);
    expect(passesHardFilters(cand({ id: 3, isVegetarian: true, equipment: ["oven"] }), u)).toBe(false);
    expect(passesHardFilters(cand({ id: 4, isVegetarian: true }), u)).toBe(true);
  });
  it("does not repeat the last shown dish", () => {
    const cs = [cand({ id: 1 }), cand({ id: 2 })];
    const rnd = mulberry32(5);
    for (let i = 0; i < 100; i++) expect(recommend(cs, user({ shownRecently: [1] }), {}, rnd)?.id).toBe(2);
  });
  it("prefers pantry matches and avoids recently cooked", () => {
    const cs = [cand({ id: 1, ingredientIds: [1, 2] }), cand({ id: 2, ingredientIds: [3, 4] })];
    const rnd = mulberry32(9);
    const u = user({ pantryIngredientIds: new Set([1, 2]), cookedDaysAgo: new Map([[1, 10]]) });
    let first = 0;
    for (let i = 0; i < 1000; i++) if (recommend(cs, u, {}, rnd)?.id === 1) first++;
    expect(first).toBeGreaterThan(550);
    const u2 = user({ cookedDaysAgo: new Map([[1, 1]]) });
    let first2 = 0;
    for (let i = 0; i < 1000; i++) if (recommend(cs, u2, {}, rnd)?.id === 1) first2++;
    expect(first2).toBeLessThan(100);
  });
  it("too_long rejection lowers long recipes", () => {
    const cs = [cand({ id: 1, totalMinutes: 90 }), cand({ id: 2, totalMinutes: 20 })];
    const rnd = mulberry32(3);
    const u = user({ recentRejections: [{ recipeId: 1, reason: "too_long", category: "dinner" }] });
    let long = 0;
    for (let i = 0; i < 1000; i++) if (recommend(cs, u, {}, rnd)?.id === 1) long++;
    expect(long).toBeLessThan(450);
  });
  it("returns null when nothing fits", () => {
    expect(recommend([cand({ id: 1, allergens: ["milk"] })], user({ allergens: ["milk"] }))).toBeNull();
  });
});

describe("menu", () => {
  it("fills days without repeating a dish on consecutive days and uses leftovers", () => {
    const cs = [
      ...[1, 2, 3, 4].map((id) => cand({ id, category: "breakfast" })),
      ...[5, 6, 7, 8].map((id) => cand({ id, category: "soups" })),
      ...[9, 10, 11, 12].map((id) => cand({ id, category: "dinner" })),
    ];
    const items = generateMenu(cs, user(), { days: 3, meals: ["breakfast", "lunch", "dinner"], people: 2, leftovers: true, maxRepeats: 1 }, mulberry32(2));
    expect(items).toHaveLength(9);
    const d1lunch = items.find((i) => i.dayIndex === 1 && i.meal === "lunch")!;
    const d0dinner = items.find((i) => i.dayIndex === 0 && i.meal === "dinner")!;
    expect(d1lunch.isLeftover).toBe(true);
    expect(d1lunch.recipeId).toBe(d0dinner.recipeId);
    expect(d0dinner.servings).toBe(4);
  });
});

describe("shopping aggregate", () => {
  const ing = { baseUnit: "g" as const };
  it("sums same ingredient and subtracts pantry", () => {
    const r = aggregate([
      { ingredientId: 1, name: "Мука", shopCategory: "grocery", amount: 200, unit: "g", ingredient: ing, isStaple: false, isOptional: false, recipeId: 1 },
      { ingredientId: 1, name: "Мука", shopCategory: "grocery", amount: 0.3, unit: "kg", ingredient: ing, isStaple: false, isOptional: false, recipeId: 2 },
      { ingredientId: 2, name: "Соль", shopCategory: "spices", amount: null, unit: "to_taste", ingredient: ing, isStaple: true, isOptional: false, recipeId: 2 },
    ], new Map([[1, { status: "have", quantity: 100 }]]));
    expect(r).toHaveLength(1);
    expect(r[0]!.amount).toBe(400);
    expect(r[0]!.recipeIds).toEqual([1, 2]);
  });
  it("keeps non-convertible units separate", () => {
    const r = aggregate([
      { ingredientId: 3, name: "Лук", shopCategory: "vegetables", amount: 1, unit: "pcs", ingredient: ing, isStaple: false, isOptional: false, recipeId: 1 },
      { ingredientId: 3, name: "Лук", shopCategory: "vegetables", amount: 100, unit: "g", ingredient: ing, isStaple: false, isOptional: false, recipeId: 2 },
    ], new Map());
    expect(r).toHaveLength(2);
  });
});
