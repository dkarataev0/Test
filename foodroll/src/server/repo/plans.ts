import "server-only";
import { z } from "zod";
import { db } from "../db";
import { scopeOf } from "./users";
import { pantryMap, userContext } from "./context";
import { catalog, toCandidate, toCard, type RecipeCard } from "../catalog";
import { generateMenu, MEAL_CATEGORIES, type Meal } from "@/domain/menu";
import { mulberry32, score, weightedPick, passesHardFilters } from "@/domain/recommend";
import { aggregate, type NeedLine } from "@/domain/shopping";
import { scaleAmount } from "@/domain/scaling";
import { activeListId, mergeLine } from "./shopping";
import { ApiError } from "../http";

export const generateSchema = z.object({
  days: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(14), z.literal(30)]),
  meals: z.array(z.enum(["breakfast", "lunch", "dinner"])).min(1).max(3),
  people: z.number().int().min(1).max(20),
  leftovers: z.boolean().default(false),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export interface PlanItem { id: number; dayIndex: number; meal: Meal; servings: number; isLeftover: boolean; recipe: RecipeCard }
export interface Plan { id: number; title: string; startsOn: string; days: number; people: number; items: PlanItem[] }

export async function generatePlan(userId: number, input: z.infer<typeof generateSchema>, seed = Date.now()): Promise<Plan> {
  const s = await scopeOf(userId);
  const c = await catalog();
  const ctx = await userContext(userId);
  const items = generateMenu(c.recipes.map(toCandidate), ctx, {
    days: input.days, meals: input.meals, people: input.people, leftovers: input.leftovers, maxRepeats: Math.max(1, Math.ceil(input.days / 7)),
  }, mulberry32(seed));
  if (items.length === 0) throw new ApiError(422, "Не нашлось подходящих блюд. Ослабьте ограничения в профиле.");
  const sql = db();
  const planId = await sql.begin(async (tx) => {
    const [p] = s.householdId
      ? await tx<{ id: number }[]>`insert into meal_plans (household_id, title, starts_on, days, people_count, settings) values (${s.householdId}, ${planTitle(input.days)}, ${input.startsOn}, ${input.days}, ${input.people}, ${tx.json(input)}) returning id`
      : await tx<{ id: number }[]>`insert into meal_plans (owner_user_id, title, starts_on, days, people_count, settings) values (${userId}, ${planTitle(input.days)}, ${input.startsOn}, ${input.days}, ${input.people}, ${tx.json(input)}) returning id`;
    for (const it of items)
      await tx`insert into meal_plan_items (meal_plan_id, day_index, meal, recipe_id, servings, is_leftover) values (${p!.id}, ${it.dayIndex}, ${it.meal}, ${it.recipeId}, ${it.servings}, ${it.isLeftover})`;
    return p!.id;
  });
  await rebuildShopping(userId, planId);
  return readPlan(planId);
}

const planTitle = (d: number) => (d === 1 ? "Меню на день" : d === 7 ? "Меню на неделю" : d === 14 ? "Меню на 2 недели" : d === 30 ? "Меню на месяц" : `Меню на ${d} дня`);

export async function currentPlan(userId: number): Promise<Plan | null> {
  const s = await scopeOf(userId);
  const [p] = await db()<{ id: number }[]>`select id from meal_plans where ${s.householdId ? db()`household_id = ${s.householdId}` : db()`owner_user_id = ${userId}`} order by created_at desc limit 1`;
  return p ? readPlan(p.id) : null;
}

export async function readPlan(id: number): Promise<Plan> {
  const sql = db();
  const [p] = await sql<{ id: number; title: string; starts_on: Date; days: number; people_count: number }[]>`select id, title, starts_on, days, people_count from meal_plans where id = ${id}`;
  if (!p) throw new ApiError(404, "Меню не найдено");
  const rows = await sql<{ id: number; day_index: number; meal: Meal; servings: number; is_leftover: boolean; recipe_id: number }[]>`select id, day_index, meal, servings, is_leftover, recipe_id from meal_plan_items where meal_plan_id = ${id} order by day_index, array_position(array['breakfast','lunch','dinner','snack'], meal)`;
  const { byId } = await catalog();
  return {
    id: p.id, title: p.title, startsOn: p.starts_on.toISOString().slice(0, 10), days: p.days, people: p.people_count,
    items: rows.filter((r) => byId.has(r.recipe_id)).map((r) => ({ id: r.id, dayIndex: r.day_index, meal: r.meal, servings: r.servings, isLeftover: r.is_leftover, recipe: toCard(byId.get(r.recipe_id)!) })),
  };
}

async function ownPlanItem(userId: number, itemId: number): Promise<{ planId: number; meal: Meal; recipeId: number; dayIndex: number }> {
  const s = await scopeOf(userId);
  const [r] = await db()<{ plan_id: number; meal: Meal; recipe_id: number; day_index: number }[]>`select i.meal_plan_id as plan_id, i.meal, i.recipe_id, i.day_index from meal_plan_items i join meal_plans p on p.id = i.meal_plan_id
    where i.id = ${itemId} and (p.owner_user_id = ${userId} or p.household_id = ${s.householdId ?? -1})`;
  if (!r) throw new ApiError(404, "Блюдо в меню не найдено");
  return { planId: r.plan_id, meal: r.meal, recipeId: r.recipe_id, dayIndex: r.day_index };
}

export const patchPlanItemSchema = z.union([
  z.object({ action: z.literal("replace"), recipeId: z.number().int().positive().optional() }),
  z.object({ action: z.literal("move"), dayIndex: z.number().int().min(0).max(30), meal: z.enum(["breakfast", "lunch", "dinner"]) }),
  z.object({ action: z.literal("servings"), servings: z.number().int().min(1).max(20) }),
]);

export async function patchPlanItem(userId: number, itemId: number, p: z.infer<typeof patchPlanItemSchema>): Promise<Plan> {
  const it = await ownPlanItem(userId, itemId);
  const sql = db();
  if (p.action === "replace") {
    let recipeId = p.recipeId;
    if (!recipeId) {
      const c = await catalog();
      const ctx = await userContext(userId);
      const inPlan = new Set((await sql<{ recipe_id: number }[]>`select recipe_id from meal_plan_items where meal_plan_id = ${it.planId}`).map((r) => r.recipe_id));
      const pool = c.recipes.map(toCandidate).filter((x) => passesHardFilters(x, ctx) && MEAL_CATEGORIES[it.meal].includes(x.category) && !inPlan.has(x.id)).map((x) => score(x, ctx));
      recipeId = weightedPick(pool, Math.random)?.id;
      if (!recipeId) throw new ApiError(422, "Нет других подходящих блюд");
    }
    await sql`update meal_plan_items set recipe_id = ${recipeId}, is_leftover = false where id = ${itemId}`;
  } else if (p.action === "move") {
    await sql.begin(async (tx) => {
      const [other] = await tx<{ id: number }[]>`select id from meal_plan_items where meal_plan_id = ${it.planId} and day_index = ${p.dayIndex} and meal = ${p.meal}`;
      if (other) {
        // меняем местами через временный слот
        await tx`update meal_plan_items set day_index = -1 where id = ${other.id}`;
        await tx`update meal_plan_items set day_index = ${p.dayIndex}, meal = ${p.meal} where id = ${itemId}`;
        await tx`update meal_plan_items set day_index = ${it.dayIndex}, meal = ${it.meal} where id = ${other.id}`;
      } else {
        await tx`update meal_plan_items set day_index = ${p.dayIndex}, meal = ${p.meal} where id = ${itemId}`;
      }
    });
  } else {
    await sql`update meal_plan_items set servings = ${p.servings} where id = ${itemId}`;
  }
  await rebuildShopping(userId, it.planId);
  return readPlan(it.planId);
}

export async function deletePlanItem(userId: number, itemId: number): Promise<Plan> {
  const it = await ownPlanItem(userId, itemId);
  await db()`delete from meal_plan_items where id = ${itemId}`;
  await rebuildShopping(userId, it.planId);
  return readPlan(it.planId);
}

/**
 * Пересобирает строки списка покупок, пришедшие из меню (source_recipe_ids непустой, не отмеченные).
 * Ручные позиции и уже купленное не трогаем.
 */
export async function rebuildShopping(userId: number, planId: number): Promise<void> {
  const s = await scopeOf(userId);
  const listId = await activeListId(s);
  const sql = db();
  const plan = await readPlan(planId);
  const { byId } = await catalog();
  const lines: NeedLine[] = [];
  for (const it of plan.items) {
    if (it.isLeftover) continue; // остатки уже приготовлены
    const r = byId.get(it.recipe.id)!;
    for (const i of r.ingredients) lines.push({
      ingredientId: i.ingredientId, name: i.name, shopCategory: i.shopCategory, amount: scaleAmount(i.amount, i.unit, r.baseServings, it.servings), unit: i.unit,
      ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, isStaple: i.isStaple, isOptional: i.isOptional, recipeId: r.id,
    });
  }
  const agg = aggregate(lines, await pantryMap(userId));
  await sql`update shopping_lists set meal_plan_id = ${planId} where id = ${listId}`;
  await sql`delete from shopping_list_items where list_id = ${listId} and not is_checked and from_plan`;
  for (const a of agg) await mergeLine(listId, userId, { ingredientId: a.ingredientId, amount: a.amount, unit: a.unit, shopCategory: a.shopCategory, recipeIds: a.recipeIds, fromPlan: true });
}
