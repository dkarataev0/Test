import "server-only";
import { db } from "../db";
import type { RejectReason, UserContext } from "@/domain/recommend";
import { getPreferences, getSettings, scopeOf } from "./users";

export async function pantryMap(userId: number): Promise<Map<number, { status: "have" | "low" | "none" | "unknown"; quantity: number | null }>> {
  const s = await scopeOf(userId);
  const rows = s.householdId
    ? await db()<{ ingredient_id: number; status: "have" | "low" | "none" | "unknown"; quantity: number | null }[]>`select ingredient_id, status, quantity from pantry_items where household_id = ${s.householdId}`
    : await db()<{ ingredient_id: number; status: "have" | "low" | "none" | "unknown"; quantity: number | null }[]>`select ingredient_id, status, quantity from pantry_items where owner_user_id = ${userId}`;
  return new Map(rows.map((r) => [r.ingredient_id, { status: r.status, quantity: r.quantity }]));
}

export async function userContext(userId: number): Promise<UserContext> {
  const sql = db();
  const [prefs, settings, pantry, favs, cooked, shown, feedback] = await Promise.all([
    getPreferences(userId),
    getSettings(userId),
    pantryMap(userId),
    sql<{ recipe_id: number }[]>`select recipe_id from favorites where user_id = ${userId}`,
    sql<{ recipe_id: number; days: number }[]>`select recipe_id, extract(day from now() - max(created_at))::int as days from recipe_history where user_id = ${userId} and event = 'cooked' and created_at > now() - interval '30 days' group by recipe_id`,
    sql<{ recipe_id: number }[]>`select recipe_id from recipe_history where user_id = ${userId} and event = 'shown' order by created_at desc limit 8`,
    sql<{ recipe_id: number; kind: string; reason: RejectReason | null; category_code: string }[]>`
      select f.recipe_id, f.kind, f.reason, r.category_code from recipe_feedback f join recipes r on r.id = f.recipe_id
      where f.user_id = ${userId} and (f.kind = 'dislike' or f.created_at > now() - interval '3 days') order by f.created_at desc limit 50`,
  ]);
  return {
    allergens: prefs.allergens,
    diets: prefs.diets,
    dislikedIngredients: prefs.dislikedIngredients,
    equipment: prefs.equipment.length > 0 ? prefs.equipment : null,
    favoriteCategories: prefs.favoriteCategories,
    maxCookMinutes: prefs.maxCookMinutes,
    budgetPerPortion: prefs.budgetPerPortionRub === null ? null : prefs.budgetPerPortionRub * 100,
    modes: settings.modes,
    pantryIngredientIds: new Set([...pantry].filter(([, v]) => v.status !== "none").map(([k]) => k)),
    favorites: new Set(favs.map((f) => f.recipe_id)),
    cookedDaysAgo: new Map(cooked.map((c) => [c.recipe_id, c.days])),
    shownRecently: shown.map((s) => s.recipe_id),
    dislikedRecipes: new Set(feedback.filter((f) => f.kind === "dislike" || f.reason === "dislike").map((f) => f.recipe_id)),
    recentRejections: feedback.filter((f) => f.kind === "reject" && f.reason).slice(0, 10).map((f) => ({ recipeId: f.recipe_id, reason: f.reason!, category: f.category_code })),
  };
}
