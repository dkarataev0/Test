import "server-only";
import { z } from "zod";
import { db } from "../db";
import { ApiError } from "../http";
import { invalidateCatalog } from "../catalog";
import { normalize } from "@/domain/search";
import { RECIPE_UNITS } from "@/domain/units";
import { CATEGORIES, EQUIPMENT } from "@/domain/categories";

export async function audit(actorId: number, action: string, entity: string, entityId: string | number | null, diff?: unknown): Promise<void> {
  await db()`insert into audit_logs (actor_id, action, entity, entity_id, diff) values (${actorId}, ${action}, ${entity}, ${entityId === null ? null : String(entityId)}, ${diff === undefined ? null : db().json(diff as never)})`;
}

// ───── Статистика ─────
export async function stats() {
  const sql = db();
  const [active] = await sql<{ dau: number; wau: number; mau: number; total: number; onboarded: number }[]>`
    select count(*) filter (where last_seen_at > now() - interval '1 day')::int as dau,
           count(*) filter (where last_seen_at > now() - interval '7 days')::int as wau,
           count(*) filter (where last_seen_at > now() - interval '30 days')::int as mau,
           count(*)::int as total, count(onboarded_at)::int as onboarded
    from users where deleted_at is null`;
  // Удержание: доля пользователей, вернувшихся на N-й день после регистрации (по событиям app_open).
  const retention = await sql<{ day: number; cohort: number; returned: number }[]>`
    with cohort as (select id, created_at::date as d from users where created_at < now() - interval '1 day' and created_at > now() - interval '90 days')
    select n as day, count(distinct c.id)::int as cohort,
      count(distinct c.id) filter (where exists (select 1 from analytics_events e where e.user_id = c.id and e.name = 'app_open' and e.created_at::date = c.d + n))::int as returned
    from cohort c cross join (values (1), (7), (30)) v(n) where c.d + n <= current_date group by n order by n`;
  const funnel = await sql<{ name: string; users: number }[]>`
    select name, count(distinct user_id)::int as users from analytics_events where created_at > now() - interval '30 days'
    and name in ('app_open','recommend_shown','recipe_opened','cook_started','cook_finished','list_added','store_opened','paywall_shown','invoice_opened')
    group by name`;
  const topRecipes = await sql<{ title: string; opened: number; cooked: number }[]>`
    select r.title, count(*) filter (where h.event = 'opened')::int as opened, count(*) filter (where h.event = 'cooked')::int as cooked
    from recipe_history h join recipes r on r.id = h.recipe_id where h.created_at > now() - interval '30 days'
    group by r.title order by cooked desc, opened desc limit 10`;
  const rejections = await sql<{ reason: string; n: number }[]>`select reason, count(*)::int as n from recipe_feedback where kind = 'reject' and created_at > now() - interval '30 days' group by reason order by n desc`;
  // Переходы в магазины — НЕ заказы. Подтверждённых заказов у нас нет (магазины их не сообщают).
  const stores = await sql<{ store_code: string; kind: string; n: number }[]>`select store_code, kind, count(*)::int as n from store_events where created_at > now() - interval '30 days' group by 1, 2 order by n desc`;
  const [pay] = await sql<{ paid: number; stars: number; refunded: number; active_pro: number }[]>`
    select count(*) filter (where status = 'paid')::int as paid, coalesce(sum(stars) filter (where status = 'paid'), 0)::int as stars,
      count(*) filter (where status = 'refunded')::int as refunded,
      (select count(distinct user_id) from subscriptions where ends_at > now() and canceled_at is null)::int as active_pro
    from payments where created_at > now() - interval '30 days'`;
  const [ai] = await sql<{ requests: number; errors: number; cost: number }[]>`
    select count(*)::int as requests, count(*) filter (where status <> 'ok')::int as errors, coalesce(sum(cost_micro_usd), 0)::bigint as cost
    from ai_requests where created_at > date_trunc('month', now())`;
  return { active, retention, funnel, topRecipes, rejections, stores, payments: pay, ai: { ...ai, costUsd: Number(ai?.cost ?? 0) / 1_000_000 } };
}

// ───── Рецепты ─────
export const recipeImportSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).default(""),
  category: z.enum(CATEGORIES.map((c) => c.code) as [string, ...string[]]),
  cuisine: z.string().max(60).nullable().default(null),
  difficulty: z.number().int().min(1).max(3),
  activeMinutes: z.number().int().min(0).max(1440),
  totalMinutes: z.number().int().min(1).max(4320),
  servings: z.number().int().min(1).max(50),
  equipment: z.array(z.enum(EQUIPMENT.map((e) => e.code) as [string, ...string[]])).default([]),
  tags: z.array(z.string().max(40)).max(20).default([]),
  source: z.string().trim().min(2).max(200),
  isAiGenerated: z.boolean().default(false),
  tips: z.string().max(1000).nullable().default(null),
  storage: z.string().max(1000).nullable().default(null),
  serving: z.string().max(1000).nullable().default(null),
  ingredients: z.array(z.object({
    name: z.string().min(1).max(80),
    amount: z.number().positive().nullable(),
    unit: z.enum(RECIPE_UNITS as unknown as [string, ...string[]]),
    optional: z.boolean().default(false),
    note: z.string().max(120).nullable().default(null),
    group: z.string().max(60).nullable().default(null),
  })).min(1).max(40),
  steps: z.array(z.object({ text: z.string().min(3).max(1500), timerMinutes: z.number().positive().max(1440).nullable().default(null), temperatureC: z.number().int().min(30).max(300).nullable().default(null) })).min(1).max(40),
}).refine((r) => r.totalMinutes >= r.activeMinutes, { message: "totalMinutes < activeMinutes" })
  .refine((r) => !r.isAiGenerated || r.source === "ai", { message: "AI-рецепты должны иметь source = 'ai'" });

export type RecipeImport = z.infer<typeof recipeImportSchema>;

/** Импорт/сохранение рецепта. Новые и импортированные рецепты попадают в черновики — публикует редактор. */
export async function saveRecipe(actorId: number, r: RecipeImport, status: "draft" | "review" = "draft"): Promise<number> {
  const sql = db();
  const id = await sql.begin(async (tx) => {
    const names = [...new Set(r.ingredients.map((i) => normalize(i.name)))];
    const found = await tx<{ alias: string; id: number }[]>`select a.alias, a.ingredient_id as id from ingredient_aliases a where a.alias = any(${names})`;
    const map = new Map(found.map((f) => [f.alias, f.id]));
    const missing = names.filter((n) => !map.has(n));
    if (missing.length) throw new ApiError(422, `Нет в справочнике ингредиентов: ${missing.join(", ")}. Сначала добавьте их.`);
    const searchText = normalize([r.title, r.description, ...r.ingredients.map((i) => i.name), ...r.tags].join(" "));
    const [row] = await tx<{ id: number }[]>`
      insert into recipes (slug, title, description, category_code, cuisine, difficulty, active_minutes, total_minutes, base_servings, tags, tips, storage_notes, serving_notes, source, is_ai_generated, status, search_text)
      values (${r.slug}, ${r.title}, ${r.description}, ${r.category}, ${r.cuisine}, ${r.difficulty}, ${r.activeMinutes}, ${r.totalMinutes}, ${r.servings}, ${r.tags}, ${r.tips}, ${r.storage}, ${r.serving}, ${r.source}, ${r.isAiGenerated}, ${status}, ${searchText})
      on conflict (slug) do update set title = excluded.title, description = excluded.description, category_code = excluded.category_code, cuisine = excluded.cuisine,
        difficulty = excluded.difficulty, active_minutes = excluded.active_minutes, total_minutes = excluded.total_minutes, base_servings = excluded.base_servings,
        tags = excluded.tags, tips = excluded.tips, storage_notes = excluded.storage_notes, serving_notes = excluded.serving_notes, source = excluded.source,
        is_ai_generated = excluded.is_ai_generated, search_text = excluded.search_text, updated_at = now()
      returning id`;
    const rid = row!.id;
    await tx`delete from recipe_ingredients where recipe_id = ${rid}`;
    await tx`delete from recipe_steps where recipe_id = ${rid}`;
    await tx`delete from recipe_equipment where recipe_id = ${rid}`;
    for (const [i, ing] of r.ingredients.entries())
      await tx`insert into recipe_ingredients (recipe_id, ingredient_id, amount, unit, note, is_optional, group_title, sort_order) values (${rid}, ${map.get(normalize(ing.name))!}, ${ing.amount}, ${ing.unit}, ${ing.note}, ${ing.optional}, ${ing.group}, ${i})`;
    for (const [i, s] of r.steps.entries())
      await tx`insert into recipe_steps (recipe_id, position, text, timer_seconds, temperature_c) values (${rid}, ${i + 1}, ${s.text}, ${s.timerMinutes ? Math.round(s.timerMinutes * 60) : null}, ${s.temperatureC})`;
    for (const e of r.equipment) await tx`insert into recipe_equipment (recipe_id, equipment_code) values (${rid}, ${e})`;
    await tx`delete from recipe_allergens where recipe_id = ${rid}`;
    await tx`insert into recipe_allergens (recipe_id, allergen_code) select distinct ${rid}::bigint, ia.allergen_code from recipe_ingredients ri join ingredient_allergens ia on ia.ingredient_id = ri.ingredient_id where ri.recipe_id = ${rid}`;
    return rid;
  });
  await audit(actorId, "save", "recipe", id, { slug: r.slug });
  invalidateCatalog();
  return id;
}

export async function setRecipeStatus(actorId: number, id: number, status: "draft" | "review" | "published" | "archived"): Promise<void> {
  const rows = await db()`update recipes set status = ${status}, verified_by = ${status === "published" ? actorId : null}, verified_at = ${status === "published" ? db()`now()` : null}, updated_at = now() where id = ${id} returning id`;
  if (!rows.length) throw new ApiError(404, "Рецепт не найден");
  await audit(actorId, `status:${status}`, "recipe", id);
  invalidateCatalog();
}

export async function adminRecipes(q: string, status: string | null) {
  const n = normalize(q);
  return db()<{ id: number; slug: string; title: string; category_code: string; status: string; source: string; is_ai_generated: boolean; updated_at: Date; images: number }[]>`
    select r.id, r.slug, r.title, r.category_code, r.status, r.source, r.is_ai_generated, r.updated_at, (select count(*)::int from recipe_images i where i.recipe_id = r.id) as images
    from recipes r where (${n} = '' or r.search_text like ${"%" + n + "%"}) and (${status}::text is null or r.status = ${status})
    order by r.updated_at desc limit 200`;
}

export async function exportRecipe(id: number): Promise<RecipeImport> {
  const sql = db();
  const [r] = await sql<{ slug: string; title: string; description: string; category_code: string; cuisine: string | null; difficulty: number; active_minutes: number; total_minutes: number; base_servings: number; tags: string[]; source: string; is_ai_generated: boolean; tips: string | null; storage_notes: string | null; serving_notes: string | null }[]>`select * from recipes where id = ${id}`;
  if (!r) throw new ApiError(404, "Рецепт не найден");
  const ings = await sql<{ name: string; amount: number | null; unit: string; is_optional: boolean; note: string | null; group_title: string | null }[]>`select i.name, ri.amount, ri.unit, ri.is_optional, ri.note, ri.group_title from recipe_ingredients ri join ingredients i on i.id = ri.ingredient_id where ri.recipe_id = ${id} order by ri.sort_order`;
  const steps = await sql<{ text: string; timer_seconds: number | null; temperature_c: number | null }[]>`select text, timer_seconds, temperature_c from recipe_steps where recipe_id = ${id} order by position`;
  const eq = await sql<{ equipment_code: string }[]>`select equipment_code from recipe_equipment where recipe_id = ${id}`;
  return {
    slug: r.slug, title: r.title, description: r.description, category: r.category_code, cuisine: r.cuisine, difficulty: r.difficulty, activeMinutes: r.active_minutes,
    totalMinutes: r.total_minutes, servings: r.base_servings, equipment: eq.map((e) => e.equipment_code), tags: r.tags, source: r.source, isAiGenerated: r.is_ai_generated,
    tips: r.tips, storage: r.storage_notes, serving: r.serving_notes,
    ingredients: ings.map((i) => ({ name: i.name, amount: i.amount, unit: i.unit, optional: i.is_optional, note: i.note, group: i.group_title })),
    steps: steps.map((s) => ({ text: s.text, timerMinutes: s.timer_seconds ? s.timer_seconds / 60 : null, temperatureC: s.temperature_c })),
  };
}

// ───── Цены ─────
export const priceSchema = z.object({
  ingredient: z.string().min(1).max(80),
  packageAmount: z.number().positive().max(100000),
  packageUnit: z.enum(["g", "ml", "pcs"]),
  priceRub: z.number().positive().max(100000),
  region: z.string().max(40).default("RU"),
  source: z.string().trim().min(3).max(200),
  observedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/** CSV: ingredient;package_amount;package_unit;price_rub;source;observed_on[;region] */
export function parsePriceCsv(csv: string): z.infer<typeof priceSchema>[] {
  const out: z.infer<typeof priceSchema>[] = [];
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const cols = line.split(/;|\t/).map((c) => c.trim());
    if (i === 0 && /ingredient/i.test(cols[0] ?? "")) continue;
    const parsed = priceSchema.safeParse({ ingredient: cols[0], packageAmount: Number(cols[1]?.replace(",", ".")), packageUnit: cols[2], priceRub: Number(cols[3]?.replace(",", ".")), source: cols[4], observedOn: cols[5], region: cols[6] || "RU" });
    if (!parsed.success) throw new ApiError(400, `Строка ${i + 1}: ${parsed.error.issues.map((x) => x.path.join(".")).join(", ")}`);
    out.push(parsed.data);
  }
  return out;
}

export async function savePrices(actorId: number, rows: z.infer<typeof priceSchema>[]): Promise<number> {
  const sql = db();
  await sql.begin(async (tx) => {
    for (const p of rows) {
      const [ing] = await tx<{ id: number; base_unit: string }[]>`select i.id, i.base_unit from ingredient_aliases a join ingredients i on i.id = a.ingredient_id where a.alias = ${normalize(p.ingredient)}`;
      if (!ing) throw new ApiError(422, `Ингредиент не найден: ${p.ingredient}`);
      if (ing.base_unit !== p.packageUnit) throw new ApiError(422, `${p.ingredient}: единица упаковки ${p.packageUnit} не совпадает с базовой (${ing.base_unit})`);
      await tx`insert into regional_price_estimates (ingredient_id, region, package_amount, package_unit, price_kopecks, source, is_demo, observed_on)
        values (${ing.id}, ${p.region}, ${p.packageAmount}, ${p.packageUnit}, ${Math.round(p.priceRub * 100)}, ${p.source}, false, ${p.observedOn})
        on conflict (ingredient_id, region, package_amount, package_unit, source) do update set price_kopecks = excluded.price_kopecks, observed_on = excluded.observed_on`;
    }
  });
  await audit(actorId, "import", "prices", null, { count: rows.length });
  invalidateCatalog();
  return rows.length;
}

export async function listPrices() {
  return db()<{ id: number; ingredient: string; package_amount: number; package_unit: string; price_kopecks: number; source: string; is_demo: boolean; observed_on: Date; region: string }[]>`
    select p.id, i.name as ingredient, p.package_amount, p.package_unit, p.price_kopecks, p.source, p.is_demo, p.observed_on, p.region
    from regional_price_estimates p join ingredients i on i.id = p.ingredient_id order by i.name, p.is_demo, p.observed_on desc`;
}

export async function deletePrice(actorId: number, id: number, demoOnly = false): Promise<void> {
  if (demoOnly) await db()`delete from regional_price_estimates where is_demo`;
  else await db()`delete from regional_price_estimates where id = ${id}`;
  await audit(actorId, "delete", "price", demoOnly ? "demo" : id);
  invalidateCatalog();
}

// ───── Ингредиенты ─────
export const ingredientSchema = z.object({
  name: z.string().trim().min(2).max(80),
  shopCategory: z.enum(["vegetables", "fruits", "meat", "fish", "dairy", "grocery", "bakery", "frozen", "spices", "drinks", "other"]),
  baseUnit: z.enum(["g", "ml", "pcs"]),
  gramsPerPiece: z.number().positive().max(10000).nullable(),
  gramsPerMl: z.number().positive().max(5).nullable(),
  isPantryStaple: z.boolean(),
  isVegetarian: z.boolean(),
  isVegan: z.boolean(),
  containsPork: z.boolean(),
  allergens: z.array(z.string().max(20)).max(10),
  aliases: z.array(z.string().max(60)).max(20),
  nutrition: z.object({ kcal: z.number().min(0).max(1000), protein: z.number().min(0).max(100), fat: z.number().min(0).max(100), carbs: z.number().min(0).max(100), source: z.string().min(3).max(200) }).nullable(),
});
export async function createIngredient(actorId: number, i: z.infer<typeof ingredientSchema>): Promise<number> {
  const id = await db().begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`insert into ingredients (name, shop_category, base_unit, grams_per_piece, grams_per_ml, is_pantry_staple, is_vegetarian, is_vegan, contains_pork)
      values (${i.name}, ${i.shopCategory}, ${i.baseUnit}, ${i.gramsPerPiece}, ${i.gramsPerMl}, ${i.isPantryStaple}, ${i.isVegetarian}, ${i.isVegan && i.isVegetarian}, ${i.containsPork}) returning id`;
    for (const a of i.allergens) await tx`insert into ingredient_allergens (ingredient_id, allergen_code) values (${row!.id}, ${a})`;
    for (const al of new Set([i.name, ...i.aliases].map(normalize))) await tx`insert into ingredient_aliases (ingredient_id, alias) values (${row!.id}, ${al}) on conflict do nothing`;
    if (i.nutrition) await tx`insert into nutrition_facts (ingredient_id, kcal, protein_g, fat_g, carbs_g, source) values (${row!.id}, ${i.nutrition.kcal}, ${i.nutrition.protein}, ${i.nutrition.fat}, ${i.nutrition.carbs}, ${i.nutrition.source})`;
    return row!.id;
  });
  await audit(actorId, "create", "ingredient", id);
  return id;
}

// ───── Тарифы, флаги, платежи, обращения, ИИ ─────
export async function tariffsAll() {
  return db()<{ code: string; title: string; stars: number; period_days: number; is_subscription: boolean; is_active: boolean }[]>`select code, title, stars, period_days, is_subscription, is_active from tariffs order by sort_order`;
}
export async function updateTariff(actorId: number, code: string, p: { stars?: number; title?: string; isActive?: boolean }): Promise<void> {
  await db()`update tariffs set stars = coalesce(${p.stars ?? null}, stars), title = coalesce(${p.title ?? null}, title), is_active = coalesce(${p.isActive ?? null}, is_active), updated_at = now() where code = ${code}`;
  await audit(actorId, "update", "tariff", code, p);
}
export async function flagsAll() {
  return db()<{ key: string; enabled: boolean; description: string }[]>`select key, enabled, description from feature_flags order by key`;
}
export async function setFlag(actorId: number, key: string, enabled: boolean): Promise<void> {
  const r = await db()`update feature_flags set enabled = ${enabled}, updated_at = now() where key = ${key} returning key`;
  if (!r.length) throw new ApiError(404, "Флаг не найден");
  await audit(actorId, enabled ? "enable" : "disable", "flag", key);
}
export async function paymentsAll() {
  return db()<{ id: number; user: string; tariff_code: string; stars: number; status: string; paid_at: Date | null; created_at: Date }[]>`
    select p.id, coalesce(u.username, u.first_name) as user, p.tariff_code, p.stars, p.status, p.paid_at, p.created_at from payments p join users u on u.id = p.user_id order by p.created_at desc limit 200`;
}
export async function reportsAll() {
  return db()<{ id: number; kind: string; message: string; status: string; recipe: string | null; created_at: Date }[]>`
    select r.id, r.kind, r.message, r.status, rc.title as recipe, r.created_at from user_reports r left join recipes rc on rc.id = r.recipe_id order by r.status = 'open' desc, r.created_at desc limit 200`;
}
export async function setReportStatus(actorId: number, id: number, status: "resolved" | "rejected" | "open"): Promise<void> {
  await db()`update user_reports set status = ${status} where id = ${id}`;
  await audit(actorId, `report:${status}`, "report", id);
}
export async function integrationsAll() {
  return db()<{ store_code: string; title: string; adapter: string; status: string; capabilities: string[]; last_checked_at: Date | null; last_error: string | null; notes: string | null }[]>`
    select i.store_code, s.title, i.adapter, i.status, i.capabilities, i.last_checked_at, i.last_error, i.notes from store_integrations i join stores s on s.code = i.store_code order by s.priority`;
}
export async function aiUsage() {
  return db()<{ day: Date; feature: string; requests: number; errors: number; cost_micro_usd: number }[]>`
    select date_trunc('day', created_at) as day, feature, count(*)::int as requests, count(*) filter (where status <> 'ok')::int as errors, coalesce(sum(cost_micro_usd), 0)::bigint as cost_micro_usd
    from ai_requests where created_at > now() - interval '30 days' group by 1, 2 order by 1 desc`;
}
