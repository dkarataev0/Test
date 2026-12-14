import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { scopeOf, type Scope } from "./users";
import { pantryMap } from "./context";
import { catalog } from "../catalog";
import { aggregate, type NeedLine } from "@/domain/shopping";
import { scaleAmount } from "@/domain/scaling";
import { ApiError } from "../http";

export interface ShoppingItem { id: number; ingredientId: number | null; name: string; amount: number | null; unit: string | null; shopCategory: string; isChecked: boolean; sourceRecipeIds: number[]; version: number }
export interface ShoppingList { id: number; title: string; isShared: boolean; shareToken: string | null; mealPlanId: number | null; items: ShoppingItem[]; updatedAt: string }

/** Активный список пользователя/семьи; создаётся при первом обращении. Список не удаляется после перехода в магазин. */
export async function activeListId(s: Scope): Promise<number> {
  const sql = db();
  const where = s.householdId ? sql`household_id = ${s.householdId}` : sql`owner_user_id = ${s.userId}`;
  const [row] = await sql<{ id: number }[]>`select id from shopping_lists where ${where} and archived_at is null order by created_at desc limit 1`;
  if (row) return row.id;
  const [created] = s.householdId
    ? await sql<{ id: number }[]>`insert into shopping_lists (household_id) values (${s.householdId}) returning id`
    : await sql<{ id: number }[]>`insert into shopping_lists (owner_user_id) values (${s.userId}) returning id`;
  return created!.id;
}

export async function getList(userId: number): Promise<ShoppingList> {
  const s = await scopeOf(userId);
  const id = await activeListId(s);
  return readList(id);
}

export async function readList(id: number): Promise<ShoppingList> {
  const sql = db();
  const [l] = await sql<{ id: number; title: string; share_token: string | null; household_id: number | null; meal_plan_id: number | null; updated_at: Date }[]>`select id, title, share_token, household_id, meal_plan_id, updated_at from shopping_lists where id = ${id}`;
  if (!l) throw new ApiError(404, "Список не найден");
  const items = await sql<{ id: number; ingredient_id: number | null; name: string; amount: number | null; unit: string | null; shop_category: string; is_checked: boolean; source_recipe_ids: number[]; version: number }[]>`
    select s.id, s.ingredient_id, coalesce(i.name, s.custom_name) as name, s.amount, s.unit, s.shop_category, s.is_checked, s.source_recipe_ids, s.version
    from shopping_list_items s left join ingredients i on i.id = s.ingredient_id where s.list_id = ${id} order by s.is_checked, s.shop_category, name`;
  return {
    id: l.id, title: l.title, isShared: l.household_id !== null, shareToken: l.share_token, mealPlanId: l.meal_plan_id, updatedAt: l.updated_at.toISOString(),
    items: items.map((i) => ({ id: i.id, ingredientId: i.ingredient_id, name: i.name, amount: i.amount, unit: i.unit, shopCategory: i.shop_category, isChecked: i.is_checked, sourceRecipeIds: i.source_recipe_ids.map(Number), version: i.version })),
  };
}

async function assertListAccess(userId: number, itemId: number): Promise<number> {
  const s = await scopeOf(userId);
  const [r] = await db()<{ list_id: number }[]>`select it.list_id from shopping_list_items it join shopping_lists l on l.id = it.list_id
    where it.id = ${itemId} and (l.owner_user_id = ${userId} or l.household_id = ${s.householdId ?? -1})`;
  if (!r) throw new ApiError(404, "Позиция не найдена");
  return r.list_id;
}

export const addItemSchema = z.union([
  z.object({ kind: z.literal("custom"), name: z.string().trim().min(1).max(120), amount: z.number().positive().max(1e6).nullable().optional(), unit: z.enum(["g", "ml", "pcs"]).nullable().optional() }),
  z.object({ kind: z.literal("ingredient"), ingredientId: z.number().int().positive(), amount: z.number().positive().max(1e6).nullable().optional() }),
  z.object({ kind: z.literal("recipe"), recipeId: z.number().int().positive(), servings: z.number().int().min(1).max(20), includeOptional: z.boolean().default(false) }),
]);

/** Добавляет позиции, сливая одинаковые продукты в одной единице. */
export async function addItems(userId: number, input: z.infer<typeof addItemSchema>): Promise<number> {
  const s = await scopeOf(userId);
  const listId = await activeListId(s);
  const sql = db();
  if (input.kind === "custom") {
    await sql`insert into shopping_list_items (list_id, custom_name, amount, unit, added_by) values (${listId}, ${input.name}, ${input.amount ?? null}, ${input.unit ?? null}, ${userId})`;
    return 1;
  }
  if (input.kind === "ingredient") {
    const [ing] = await sql<{ base_unit: string; shop_category: string }[]>`select base_unit, shop_category from ingredients where id = ${input.ingredientId}`;
    if (!ing) throw new ApiError(404, "Продукт не найден");
    await mergeLine(listId, userId, { ingredientId: input.ingredientId, amount: input.amount ?? null, unit: input.amount ? ing.base_unit : null, shopCategory: ing.shop_category, recipeIds: [] });
    return 1;
  }
  const { byId } = await catalog();
  const r = byId.get(input.recipeId);
  if (!r) throw new ApiError(404, "Рецепт не найден");
  const lines: NeedLine[] = r.ingredients.map((i) => ({
    ingredientId: i.ingredientId, name: i.name, shopCategory: i.shopCategory, amount: scaleAmount(i.amount, i.unit, r.baseServings, input.servings), unit: i.unit,
    ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, isStaple: i.isStaple, isOptional: i.isOptional, recipeId: r.id,
  }));
  const agg = aggregate(lines, await pantryMap(userId), { includeOptional: input.includeOptional });
  for (const a of agg) await mergeLine(listId, userId, { ingredientId: a.ingredientId, amount: a.amount, unit: a.unit, shopCategory: a.shopCategory, recipeIds: a.recipeIds });
  return agg.length;
}

export async function mergeLine(listId: number, userId: number, l: { ingredientId: number; amount: number | null; unit: string | null; shopCategory: string; recipeIds: number[]; fromPlan?: boolean }): Promise<void> {
  const fromPlan = l.fromPlan ?? false;
  const sql = db();
  const [existing] = await sql<{ id: number; amount: number | null }[]>`select id, amount from shopping_list_items
    where list_id = ${listId} and ingredient_id = ${l.ingredientId} and unit is not distinct from ${l.unit} and not is_checked and from_plan = ${fromPlan} limit 1`;
  if (existing) {
    const amount = existing.amount !== null && l.amount !== null ? Math.round((existing.amount + l.amount) * 100) / 100 : existing.amount ?? l.amount;
    await sql`update shopping_list_items set amount = ${amount}, source_recipe_ids = array(select distinct unnest(source_recipe_ids || ${l.recipeIds}::bigint[])),
      version = version + 1, updated_at = now() where id = ${existing.id}`;
  } else {
    await sql`insert into shopping_list_items (list_id, ingredient_id, amount, unit, shop_category, source_recipe_ids, added_by, from_plan)
      values (${listId}, ${l.ingredientId}, ${l.amount}, ${l.unit}, ${l.shopCategory}, ${l.recipeIds}, ${userId}, ${fromPlan})`;
  }
  await sql`update shopping_lists set updated_at = now() where id = ${listId}`;
}

export const patchItemSchema = z.object({
  version: z.number().int().positive(),
  isChecked: z.boolean().optional(),
  amount: z.number().positive().max(1e6).nullable().optional(),
});
/** Оптимистичная блокировка: если позицию уже изменил член семьи, вернём 409 и свежую версию. */
export async function patchItem(userId: number, itemId: number, p: z.infer<typeof patchItemSchema>): Promise<ShoppingItem> {
  const listId = await assertListAccess(userId, itemId);
  const sql = db();
  const rows = await sql<{ id: number }[]>`update shopping_list_items set
      is_checked = coalesce(${p.isChecked ?? null}, is_checked),
      amount = ${p.amount === undefined ? sql`amount` : p.amount},
      version = version + 1, updated_at = now()
    where id = ${itemId} and version = ${p.version} returning id`;
  if (rows.length === 0) throw new ApiError(409, "Позицию уже изменили. Обновили список.", "conflict");
  await sql`update shopping_lists set updated_at = now() where id = ${listId}`;
  const list = await readList(listId);
  return list.items.find((i) => i.id === itemId)!;
}

export async function deleteItem(userId: number, itemId: number): Promise<void> {
  await assertListAccess(userId, itemId);
  await db()`delete from shopping_list_items where id = ${itemId}`;
}

export async function clearChecked(userId: number): Promise<void> {
  const id = await activeListId(await scopeOf(userId));
  await db()`delete from shopping_list_items where list_id = ${id} and is_checked`;
}

/** Ссылка «только чтение» для тех, кто не в семье. */
export async function shareToken(userId: number): Promise<string> {
  const id = await activeListId(await scopeOf(userId));
  const token = randomBytes(16).toString("base64url");
  const [r] = await db()<{ share_token: string }[]>`update shopping_lists set share_token = coalesce(share_token, ${token}) where id = ${id} returning share_token`;
  return r!.share_token;
}

export async function listByShareToken(token: string): Promise<ShoppingList> {
  const [r] = await db()<{ id: number }[]>`select id from shopping_lists where share_token = ${token} and archived_at is null`;
  if (!r) throw new ApiError(404, "Список не найден или доступ закрыт");
  const l = await readList(r.id);
  return { ...l, shareToken: null };
}

export function listAsText(l: ShoppingList, fmt: (amount: number | null, unit: string | null) => string): string {
  const lines = l.items.filter((i) => !i.isChecked).map((i) => `• ${i.name}${i.amount !== null ? ` — ${fmt(i.amount, i.unit)}` : ""}`);
  return `🛒 ${l.title}\n${lines.join("\n")}`;
}
