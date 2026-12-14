import "server-only";
import { z } from "zod";
import { db } from "../db";
import { ApiError } from "../http";
import { catalog, toCard, type RecipeCard } from "../catalog";
import { REJECT_REASONS } from "@/domain/recommend";

export const feedbackSchema = z.object({
  kind: z.enum(["like", "dislike", "reject"]),
  reason: z.enum(REJECT_REASONS.map((r) => r.code) as ["expensive", ...string[]]).optional(),
  rating: z.number().int().min(1).max(5).optional(),
});

export async function addFeedback(userId: number, recipeId: number, f: z.infer<typeof feedbackSchema>): Promise<void> {
  await assertRecipe(recipeId);
  await db()`insert into recipe_feedback (user_id, recipe_id, kind, reason, rating) values (${userId}, ${recipeId}, ${f.kind}, ${f.reason ?? null}, ${f.rating ?? null})`;
  if (f.kind === "reject") await db()`insert into recipe_history (user_id, recipe_id, event) values (${userId}, ${recipeId}, 'skipped')`;
}

async function assertRecipe(id: number): Promise<void> {
  const { byId } = await catalog();
  if (!byId.has(id)) throw new ApiError(404, "Рецепт не найден");
}

export async function setFavorite(userId: number, recipeId: number, on: boolean, limit: number | null): Promise<void> {
  await assertRecipe(recipeId);
  if (!on) { await db()`delete from favorites where user_id = ${userId} and recipe_id = ${recipeId}`; return; }
  if (limit !== null) {
    const [c] = await db()<{ n: number }[]>`select count(*)::int as n from favorites where user_id = ${userId}`;
    if ((c?.n ?? 0) >= limit) throw new ApiError(402, `В бесплатной версии можно сохранить до ${limit} рецептов. Оформите PRO, чтобы снять ограничение.`, "pro_required");
  }
  await db()`insert into favorites (user_id, recipe_id) values (${userId}, ${recipeId}) on conflict do nothing`;
}

export async function favorites(userId: number): Promise<RecipeCard[]> {
  const rows = await db()<{ recipe_id: number }[]>`select recipe_id from favorites where user_id = ${userId} order by created_at desc`;
  const { byId } = await catalog();
  return rows.map((r) => byId.get(r.recipe_id)).filter((r) => r !== undefined).map(toCard);
}

export async function history(userId: number, limit = 50): Promise<{ at: string; event: string; recipe: RecipeCard }[]> {
  const rows = await db()<{ recipe_id: number; event: string; created_at: Date }[]>`
    select recipe_id, event, created_at from recipe_history where user_id = ${userId} and event in ('cooked','opened') order by created_at desc limit ${limit}`;
  const { byId } = await catalog();
  return rows.filter((r) => byId.has(r.recipe_id)).map((r) => ({ at: r.created_at.toISOString(), event: r.event, recipe: toCard(byId.get(r.recipe_id)!) }));
}

export async function recordOpen(userId: number, recipeId: number): Promise<void> {
  await db()`insert into recipe_history (user_id, recipe_id, event) values (${userId}, ${recipeId}, 'opened')`;
}

// ───── Режим готовки ─────
export const timerSchema = z.object({ id: z.string().max(40), label: z.string().max(120), endsAt: z.string().datetime().nullable(), remainingMs: z.number().int().min(0).max(86_400_000), running: z.boolean() });
export const cookingPatchSchema = z.object({ currentStep: z.number().int().min(0).max(100).optional(), timers: z.array(timerSchema).max(10).optional() });

export interface CookingSession { id: number; recipeId: number; slug: string; servings: number; currentStep: number; timers: z.infer<typeof timerSchema>[]; startedAt: string }

export async function startCooking(userId: number, recipeId: number, servings: number): Promise<CookingSession> {
  await assertRecipe(recipeId);
  const sql = db();
  await sql`update cooking_sessions set status = 'abandoned', updated_at = now() where user_id = ${userId} and status = 'active' and recipe_id <> ${recipeId}`;
  const [existing] = await sql<{ id: number }[]>`select id from cooking_sessions where user_id = ${userId} and status = 'active'`;
  if (existing) { await sql`update cooking_sessions set servings = ${servings}, updated_at = now() where id = ${existing.id}`; return (await activeCooking(userId))!; }
  await sql`insert into cooking_sessions (user_id, recipe_id, servings) values (${userId}, ${recipeId}, ${servings})`;
  return (await activeCooking(userId))!;
}

export async function activeCooking(userId: number): Promise<CookingSession | null> {
  const [r] = await db()<{ id: number; recipe_id: number; servings: number; current_step: number; timers: z.infer<typeof timerSchema>[]; started_at: Date }[]>`
    select id, recipe_id, servings, current_step, timers, started_at from cooking_sessions where user_id = ${userId} and status = 'active' and updated_at > now() - interval '24 hours'`;
  if (!r) return null;
  const { byId } = await catalog();
  const rec = byId.get(r.recipe_id);
  if (!rec) return null;
  return { id: r.id, recipeId: r.recipe_id, slug: rec.slug, servings: r.servings, currentStep: r.current_step, timers: r.timers, startedAt: r.started_at.toISOString() };
}

export async function patchCooking(userId: number, id: number, p: z.infer<typeof cookingPatchSchema>): Promise<void> {
  const rows = await db()`update cooking_sessions set current_step = coalesce(${p.currentStep ?? null}, current_step),
    timers = coalesce(${p.timers ? db().json(p.timers) : null}::jsonb, timers), updated_at = now()
    where id = ${id} and user_id = ${userId} and status = 'active' returning id`;
  if (rows.length === 0) throw new ApiError(404, "Сессия готовки не найдена");
}

export async function finishCooking(userId: number, id: number, rating: number | null): Promise<{ recipeId: number }> {
  const [r] = await db()<{ recipe_id: number }[]>`update cooking_sessions set status = 'finished', finished_at = now(), updated_at = now()
    where id = ${id} and user_id = ${userId} and status = 'active' returning recipe_id`;
  if (!r) throw new ApiError(404, "Сессия готовки не найдена");
  await db()`insert into recipe_history (user_id, recipe_id, event) values (${userId}, ${r.recipe_id}, 'cooked')`;
  if (rating) await db()`insert into recipe_feedback (user_id, recipe_id, kind, rating) values (${userId}, ${r.recipe_id}, ${rating >= 4 ? "like" : "dislike"}, ${rating})`;
  return { recipeId: r.recipe_id };
}

export const reportSchema = z.object({ recipeId: z.number().int().positive().nullable(), kind: z.enum(["recipe_error", "price_error", "bug", "other"]), message: z.string().trim().min(3).max(2000) });
export async function addReport(userId: number, r: z.infer<typeof reportSchema>): Promise<void> {
  await db()`insert into user_reports (user_id, recipe_id, kind, message) values (${userId}, ${r.recipeId}, ${r.kind}, ${r.message})`;
}

const EVENT_NAMES = ["app_open", "recommend_shown", "recipe_opened", "cook_started", "cook_finished", "list_added", "store_opened", "plan_generated", "onboarding_done", "paywall_shown", "invoice_opened"] as const;
export const eventSchema = z.object({ name: z.enum(EVENT_NAMES), props: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()])).optional() });
export async function track(userId: number | null, name: string, props: Record<string, unknown> = {}): Promise<void> {
  await db()`insert into analytics_events (user_id, name, props) values (${userId}, ${name}, ${db().json(props as never)})`;
}
