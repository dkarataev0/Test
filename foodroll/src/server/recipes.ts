import "server-only";
import { db } from "./db";
import { catalog, toCandidate, toCard, type CatalogRecipe, type CoverCredit, type RecipeCard } from "./catalog";
import { pantryMap, userContext } from "./repo/context";
import { computeCost, type CostSummary } from "@/domain/cost";
import { computeNutrition, type NutritionResult } from "@/domain/nutrition";
import { scaleAmount, clampServings } from "@/domain/scaling";
import { passesHardFilters, recommend as pick, type Filters } from "@/domain/recommend";
import { search } from "@/domain/search";
import { formatAmount } from "@/domain/units";
import { ApiError } from "./http";

export interface RecipeDetail extends RecipeCard {
  cuisine: string | null;
  activeMinutes: number;
  servings: number;
  equipment: string[];
  source: string;
  tips: string | null;
  storageNotes: string | null;
  servingNotes: string | null;
  ingredients: { ingredientId: number; name: string; amount: number | null; unit: string; display: string; note: string | null; group: string | null; status: string; pantryUncertain: boolean; isOptional: boolean }[];
  steps: { position: number; text: string; timerSeconds: number | null; temperatureC: number | null }[];
  cost: Omit<CostSummary, "lines">;
  nutrition: NutritionResult;
  isFavorite: boolean;
  allergenWarning: string[];
  coverCredit: CoverCredit | null;          // аллергены рецепта, совпадающие с профилем (если открыли вручную)
}

export async function recipeDetail(slug: string, userId: number, servingsReq?: number): Promise<RecipeDetail> {
  const { bySlug } = await catalog();
  const r = bySlug.get(slug);
  if (!r) throw new ApiError(404, "Рецепт не найден");
  const servings = clampServings(servingsReq ?? r.baseServings);
  const sql = db();
  const [pantry, steps, extra, fav, prefs] = await Promise.all([
    pantryMap(userId),
    sql<{ position: number; text: string; timer_seconds: number | null; temperature_c: number | null }[]>`select position, text, timer_seconds, temperature_c from recipe_steps where recipe_id = ${r.id} order by position`,
    sql<{ tips: string | null; storage_notes: string | null; serving_notes: string | null }[]>`select tips, storage_notes, serving_notes from recipes where id = ${r.id}`,
    sql`select 1 from favorites where user_id = ${userId} and recipe_id = ${r.id}`,
    sql<{ allergens: string[] }[]>`select allergens from user_preferences where user_id = ${userId}`,
  ]);
  const scaled = r.ingredients.map((i) => ({ ...i, amount: scaleAmount(i.amount, i.unit, r.baseServings, servings) }));
  const cost = computeCost(scaled.map((i) => ({
    ingredientId: i.ingredientId, name: i.name, amount: i.amount, unit: i.unit, isOptional: i.isOptional, isStaple: i.isStaple,
    ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, price: i.price, pantry: pantry.get(i.ingredientId),
  })), servings);
  const nutrition = computeNutrition(scaled.map((i) => ({
    amount: i.amount, unit: i.unit, isOptional: i.isOptional, ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, per100: i.per100,
  })), servings);
  const { lines, ...costRest } = cost;
  const userAllergens = prefs[0]?.allergens ?? [];
  return {
    ...toCard(r),
    cuisine: r.cuisine, activeMinutes: r.activeMinutes, servings, equipment: r.equipment, source: r.source,
    tips: extra[0]?.tips ?? null, storageNotes: extra[0]?.storage_notes ?? null, servingNotes: extra[0]?.serving_notes ?? null,
    ingredients: scaled.map((i, idx) => ({
      ingredientId: i.ingredientId, name: i.name, amount: i.amount, unit: i.unit, display: formatAmount(i.amount, i.unit), note: i.note, group: i.group,
      status: lines[idx]!.status, pantryUncertain: lines[idx]!.pantryUncertain, isOptional: i.isOptional,
    })),
    steps: steps.map((s) => ({ position: s.position, text: s.text, timerSeconds: s.timer_seconds, temperatureC: s.temperature_c })),
    cost: costRest, nutrition, isFavorite: fav.length > 0,
    allergenWarning: r.allergens.filter((a) => userAllergens.includes(a)),
    coverCredit: r.coverCredit,
  };
}

export interface CatalogQuery {
  q?: string; category?: string; maxMinutes?: number; maxCostRub?: number; tag?: string; difficulty?: number;
  fromPantry?: boolean; sort?: "relevance" | "fast" | "cheap" | "light"; limit: number; offset: number; ignoreProfile?: boolean;
}

export async function listRecipes(userId: number, q: CatalogQuery): Promise<{ items: (RecipeCard & { pantryMatch: number })[]; total: number; hiddenByProfile: number }> {
  const c = await catalog();
  const ctx = await userContext(userId);
  let list: CatalogRecipe[] = c.recipes;
  if (q.q && q.q.trim()) {
    const hits = search(c.index, q.q, c.synonyms);
    list = hits.map((h) => c.byId.get(h.id)!).filter(Boolean);
  }
  const before = list.length;
  if (!q.ignoreProfile) list = list.filter((r) => passesHardFilters(toCandidate(r), { ...ctx, dislikedRecipes: new Set() }));
  const hiddenByProfile = before - list.length;
  if (q.category) list = list.filter((r) => r.category === q.category);
  if (q.maxMinutes) list = list.filter((r) => r.totalMinutes <= q.maxMinutes!);
  if (q.maxCostRub) list = list.filter((r) => r.costPerPortion !== null && r.costPerPortion <= q.maxCostRub! * 100);
  if (q.tag) list = list.filter((r) => r.tags.includes(q.tag!));
  if (q.difficulty) list = list.filter((r) => r.difficulty <= q.difficulty!);
  const match = (r: CatalogRecipe) => {
    const req = r.ingredients.filter((i) => !i.isOptional && !i.isStaple);
    return req.length === 0 ? 1 : req.filter((i) => ctx.pantryIngredientIds.has(i.ingredientId)).length / req.length;
  };
  let items = list.map((r) => ({ ...toCard(r), pantryMatch: Math.round(match(r) * 100) }));
  if (q.fromPantry) items = items.filter((i) => i.pantryMatch >= 50).sort((a, b) => b.pantryMatch - a.pantryMatch);
  else if (q.sort === "fast") items.sort((a, b) => a.totalMinutes - b.totalMinutes);
  else if (q.sort === "cheap") items.sort((a, b) => (a.costPerPortion ?? Infinity) - (b.costPerPortion ?? Infinity));
  else if (q.sort === "light") items.sort((a, b) => (a.kcalPerPortion ?? Infinity) - (b.kcalPerPortion ?? Infinity));
  return { items: items.slice(q.offset, q.offset + q.limit), total: items.length, hiddenByProfile };
}

export async function recommendFor(userId: number, f: Filters): Promise<{ card: RecipeCard & { pantryMatch: number }; reasons: string[] } | null> {
  const c = await catalog();
  const ctx = await userContext(userId);
  const res = pick(c.recipes.map(toCandidate), ctx, f);
  if (!res) return null;
  const r = c.byId.get(res.id)!;
  await db()`insert into recipe_history (user_id, recipe_id, event) values (${userId}, ${r.id}, 'shown')`;
  const req = r.ingredients.filter((i) => !i.isOptional && !i.isStaple);
  const have = req.filter((i) => ctx.pantryIngredientIds.has(i.ingredientId)).length;
  return { card: { ...toCard(r), pantryMatch: req.length ? Math.round((have / req.length) * 100) : 100 }, reasons: res.reasons };
}
