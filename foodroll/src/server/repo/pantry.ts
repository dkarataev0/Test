import "server-only";
import { z } from "zod";
import { db } from "../db";
import { scopeOf } from "./users";
import { normalize, levenshtein } from "@/domain/search";
import { ApiError } from "../http";

export const pantryStatus = z.enum(["have", "low", "none", "unknown"]);
export const pantryUpsertSchema = z.object({
  items: z.array(z.object({
    ingredientId: z.number().int().positive(),
    status: pantryStatus.default("have"),
    quantity: z.number().nonnegative().max(1_000_000).nullable().optional(),
    expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })).min(1).max(100),
  reason: z.enum(["manual", "purchase", "ai_confirmed", "correction"]).default("manual"),
});

export interface PantryItem { id: number; ingredientId: number; name: string; status: string; quantity: number | null; baseUnit: string; shopCategory: string; expiresOn: string | null; updatedAt: string }

export async function listPantry(userId: number): Promise<PantryItem[]> {
  const s = await scopeOf(userId);
  const rows = await db()<{ id: number; ingredient_id: number; name: string; status: string; quantity: number | null; base_unit: string; shop_category: string; expires_on: Date | null; updated_at: Date }[]>`
    select p.id, p.ingredient_id, i.name, p.status, p.quantity, i.base_unit, i.shop_category, p.expires_on, p.updated_at
    from pantry_items p join ingredients i on i.id = p.ingredient_id
    where ${s.householdId ? db()`p.household_id = ${s.householdId}` : db()`p.owner_user_id = ${userId}`}
    order by i.shop_category, i.name`;
  return rows.map((r) => ({ id: r.id, ingredientId: r.ingredient_id, name: r.name, status: r.status, quantity: r.quantity, baseUnit: r.base_unit, shopCategory: r.shop_category, expiresOn: r.expires_on?.toISOString().slice(0, 10) ?? null, updatedAt: r.updated_at.toISOString() }));
}

export async function upsertPantry(userId: number, input: z.infer<typeof pantryUpsertSchema>): Promise<void> {
  const s = await scopeOf(userId);
  await db().begin(async (tx) => {
    for (const it of input.items) {
      const owner = s.householdId ? null : userId;
      const [row] = s.householdId
        ? await tx<{ id: number }[]>`insert into pantry_items (household_id, ingredient_id, status, quantity, expires_on) values (${s.householdId}, ${it.ingredientId}, ${it.status}, ${it.quantity ?? null}, ${it.expiresOn ?? null})
            on conflict (household_id, ingredient_id) where household_id is not null do update set status = excluded.status, quantity = excluded.quantity, expires_on = coalesce(excluded.expires_on, pantry_items.expires_on), updated_at = now() returning id`
        : await tx<{ id: number }[]>`insert into pantry_items (owner_user_id, ingredient_id, status, quantity, expires_on) values (${owner}, ${it.ingredientId}, ${it.status}, ${it.quantity ?? null}, ${it.expiresOn ?? null})
            on conflict (owner_user_id, ingredient_id) where owner_user_id is not null do update set status = excluded.status, quantity = excluded.quantity, expires_on = coalesce(excluded.expires_on, pantry_items.expires_on), updated_at = now() returning id`;
      await tx`insert into pantry_transactions (pantry_item_id, user_id, delta, new_status, reason) values (${row!.id}, ${userId}, ${it.quantity ?? null}, ${it.status}, ${input.reason})`;
    }
  });
}

async function ownItem(userId: number, id: number): Promise<void> {
  const s = await scopeOf(userId);
  const [r] = await db()`select 1 from pantry_items where id = ${id} and (owner_user_id = ${userId} or household_id = ${s.householdId ?? -1})`;
  if (!r) throw new ApiError(404, "Продукт не найден");
}

export async function updatePantryItem(userId: number, id: number, p: { status?: string; quantity?: number | null }): Promise<void> {
  await ownItem(userId, id);
  await db()`update pantry_items set status = coalesce(${p.status ?? null}, status), quantity = ${p.quantity === undefined ? db()`quantity` : p.quantity}, updated_at = now() where id = ${id}`;
  await db()`insert into pantry_transactions (pantry_item_id, user_id, delta, new_status, reason) values (${id}, ${userId}, ${p.quantity ?? null}, ${p.status ?? null}, 'correction')`;
}

export async function deletePantryItem(userId: number, id: number): Promise<void> {
  await ownItem(userId, id);
  await db()`delete from pantry_items where id = ${id}`;
}

/** Списание после готовки — только переданные пользователем позиции (подтверждение на клиенте). */
export const consumeSchema = z.object({
  recipeId: z.number().int().positive(),
  items: z.array(z.object({ ingredientId: z.number().int().positive(), amount: z.number().positive().nullable(), markAs: pantryStatus.optional() })).max(60),
});
export async function consume(userId: number, input: z.infer<typeof consumeSchema>): Promise<number> {
  const s = await scopeOf(userId);
  let changed = 0;
  await db().begin(async (tx) => {
    for (const it of input.items) {
      const [row] = await tx<{ id: number; quantity: number | null }[]>`select id, quantity from pantry_items where ingredient_id = ${it.ingredientId}
        and ${s.householdId ? tx`household_id = ${s.householdId}` : tx`owner_user_id = ${userId}`} for update`;
      if (!row) continue;
      let q = row.quantity;
      let status = it.markAs ?? null;
      if (q !== null && it.amount !== null) { q = Math.max(0, Math.round((q - it.amount) * 100) / 100); if (!status) status = q === 0 ? "none" : "have"; }
      await tx`update pantry_items set quantity = ${q}, status = coalesce(${status}, status), updated_at = now() where id = ${row.id}`;
      await tx`insert into pantry_transactions (pantry_item_id, user_id, delta, new_status, reason, recipe_id) values (${row.id}, ${userId}, ${it.amount === null ? null : -it.amount}, ${status}, 'cooked', ${input.recipeId})`;
      changed++;
    }
  });
  return changed;
}

/** Сопоставление свободного текста со справочником ингредиентов (без ИИ): «молоко 1 л, 2 яйца, сыр». */
export interface ParsedItem { raw: string; ingredientId: number | null; name: string | null; quantity: number | null; unit: string | null; confidence: number }
const UNIT_RE = /(\d+(?:[.,]\d+)?)\s*(кг|г|гр|л|мл|шт|штук|штуки|пачк[аи]?|уп)?\.?/i;
export async function parseFreeText(text: string): Promise<ParsedItem[]> {
  const parts = text.split(/[,;\n]+| и /).map((p) => p.trim()).filter(Boolean).slice(0, 40);
  const aliases = await db()<{ alias: string; ingredient_id: number; name: string; base_unit: string }[]>`
    select a.alias, a.ingredient_id, i.name, i.base_unit from ingredient_aliases a join ingredients i on i.id = a.ingredient_id`;
  return parts.map((raw) => {
    const m = raw.match(UNIT_RE);
    let quantity = m ? Number(m[1]!.replace(",", ".")) : null;
    let unit: string | null = null;
    const u = m?.[2]?.toLowerCase();
    if (u === "кг") { quantity = quantity! * 1000; unit = "g"; } else if (u === "г" || u === "гр") unit = "g";
    else if (u === "л") { quantity = quantity! * 1000; unit = "ml"; } else if (u === "мл") unit = "ml";
    else if (u?.startsWith("шт")) unit = "pcs";
    const words = normalize(raw.replace(UNIT_RE, " "));
    let best: { a: (typeof aliases)[number]; score: number } | null = null;
    for (const a of aliases) {
      let score = 0;
      if (words === a.alias) score = 1;
      else if (words.includes(a.alias) || a.alias.includes(words)) score = 0.8 * Math.min(words.length, a.alias.length) / Math.max(words.length, a.alias.length) + 0.15;
      else if (words.length >= 4 && levenshtein(words, a.alias, 2) <= (words.length >= 8 ? 2 : 1)) score = 0.6;
      if (score > (best?.score ?? 0)) best = { a, score };
    }
    if (!best || best.score < 0.45) return { raw, ingredientId: null, name: null, quantity, unit, confidence: 0 };
    if (unit && unit !== best.a.base_unit) { quantity = null; unit = null; } // не смешиваем единицы без коэффициента
    if (!unit && quantity !== null && best.a.base_unit === "pcs") unit = "pcs";
    if (!unit) quantity = null;
    return { raw, ingredientId: best.a.ingredient_id, name: best.a.name, quantity, unit, confidence: Math.round(best.score * 100) / 100 };
  });
}

export async function searchIngredients(q: string, limit = 12): Promise<{ id: number; name: string; baseUnit: string; shopCategory: string }[]> {
  const n = normalize(q);
  if (!n) {
    return db()<{ id: number; name: string; baseUnit: string; shopCategory: string }[]>`select id, name, base_unit as "baseUnit", shop_category as "shopCategory" from ingredients where not is_pantry_staple order by name limit ${limit}`;
  }
  return db()<{ id: number; name: string; baseUnit: string; shopCategory: string }[]>`
    select i.id, i.name, i.base_unit as "baseUnit", i.shop_category as "shopCategory"
    from ingredients i join ingredient_aliases a on a.ingredient_id = i.id
    where a.alias like ${n + "%"} or a.alias like ${"% " + n + "%"} or similarity(a.alias, ${n}) > 0.35
    group by i.id order by max(case when a.alias like ${n + "%"} then 2 else similarity(a.alias, ${n}) end) desc, i.name limit ${limit}`;
}
