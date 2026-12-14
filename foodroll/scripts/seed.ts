/* Заполняет справочники и стартовый каталог. Повторный запуск безопасен (upsert по ключам).
   Флаги: --demo-prices — загрузить демо-цены (is_demo = true). */
import postgres from "postgres";
import path from "node:path";
import { INGREDIENTS, NUTRITION_SOURCE } from "../db/seed/ingredients";
import { RECIPES, RECIPE_SOURCE } from "../db/seed/recipes";
import { DEMO_PRICES, DEMO_PRICE_DATE, DEMO_PRICE_SOURCE } from "../db/seed/demo-prices";
import { RECIPE_PHOTOS } from "../db/seed/photos";
import { ALLERGENS, CATEGORIES, EQUIPMENT } from "../src/domain/categories";
import { normalize } from "../src/domain/search";

export const STORES = [
  { code: "vkusvill", title: "ВкусВилл", url: "https://vkusvill.ru", priority: 1, adapter: "vkusvill_mcp" },
  { code: "kuper", title: "Купер", url: "https://kuper.ru", priority: 2, adapter: "link_out" },
  { code: "pyaterochka", title: "Пятёрочка", url: "https://5ka.ru", priority: 10, adapter: "link_out" },
  { code: "magnit", title: "Магнит", url: "https://magnit.ru", priority: 11, adapter: "link_out" },
  { code: "perekrestok", title: "Перекрёсток", url: "https://www.perekrestok.ru", priority: 12, adapter: "link_out" },
  { code: "lenta", title: "Лента", url: "https://lenta.com", priority: 13, adapter: "link_out" },
  { code: "okey", title: "О'КЕЙ", url: "https://www.okeydostavka.ru", priority: 14, adapter: "link_out" },
  { code: "auchan", title: "Ашан", url: "https://www.auchan.ru", priority: 15, adapter: "link_out" },
  { code: "metro", title: "METRO", url: "https://online.metro-cc.ru", priority: 16, adapter: "link_out" },
  { code: "samokat", title: "Самокат", url: "https://samokat.ru", priority: 17, adapter: "link_out" },
  { code: "lavka", title: "Яндекс Лавка", url: "https://lavka.yandex.ru", priority: 18, adapter: "link_out" },
];

const SYNONYMS: [string, string][] = [
  ["курятина", "курица"], ["куриц", "куриное филе"], ["картошка", "картофель"], ["макарошки", "макароны"], ["паста", "спагетти"],
  ["котлетки", "котлеты"], ["блинчики", "блины"], ["суп", "борщ"], ["суп", "щи"], ["рыбка", "рыба"], ["рыба", "минтай"], ["рыба", "лосось"],
  ["сладкое", "десерт"], ["пирог", "шарлотка"], ["каша", "овсянка"], ["оладушки", "оладьи"], ["постное", "веганское"],
];

const UNIT_BY_SEED: Record<string, string> = {};

export async function seed(url: string, opts: { demoPrices: boolean }, log = console.log): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      for (const [i, c] of CATEGORIES.entries())
        await tx`insert into recipe_categories (code, title, sort_order) values (${c.code}, ${c.title}, ${i}) on conflict (code) do update set title = excluded.title, sort_order = excluded.sort_order`;
      for (const a of ALLERGENS) await tx`insert into allergens (code, title) values (${a.code}, ${a.title}) on conflict (code) do update set title = excluded.title`;
      for (const e of EQUIPMENT) await tx`insert into cooking_equipment (code, title) values (${e.code}, ${e.title}) on conflict (code) do update set title = excluded.title`;

      // Ингредиенты
      const ingIds = new Map<string, number>();
      for (const i of INGREDIENTS) {
        const vegetarian = !i.meat;
        const vegan = !i.meat && !i.animal;
        const [row] = await tx<{ id: string }[]>`
          insert into ingredients (name, shop_category, base_unit, grams_per_piece, grams_per_ml, is_pantry_staple, is_vegetarian, is_vegan, contains_pork, shelf_life_days)
          values (${i.name}, ${i.cat}, ${i.base}, ${i.gpp ?? null}, ${i.gpm ?? null}, ${i.staple ?? false}, ${vegetarian}, ${vegan}, ${i.pork ?? false}, ${i.shelf ?? null})
          on conflict (name) do update set shop_category = excluded.shop_category, base_unit = excluded.base_unit,
            grams_per_piece = excluded.grams_per_piece, grams_per_ml = excluded.grams_per_ml, is_pantry_staple = excluded.is_pantry_staple,
            is_vegetarian = excluded.is_vegetarian, is_vegan = excluded.is_vegan, contains_pork = excluded.contains_pork, shelf_life_days = excluded.shelf_life_days
          returning id`;
        const id = Number(row!.id);
        ingIds.set(i.name, id);
        UNIT_BY_SEED[i.name] = i.base;
        await tx`delete from ingredient_allergens where ingredient_id = ${id}`;
        for (const a of i.allergens ?? []) await tx`insert into ingredient_allergens (ingredient_id, allergen_code) values (${id}, ${a})`;
        for (const al of [i.name.toLowerCase(), ...(i.aliases ?? [])])
          await tx`insert into ingredient_aliases (ingredient_id, alias) values (${id}, ${normalize(al)}) on conflict (alias) do nothing`;
        if (i.n) {
          const [kcal, p, f, c] = i.n;
          await tx`insert into nutrition_facts (ingredient_id, kcal, protein_g, fat_g, carbs_g, source) values (${id}, ${kcal}, ${p}, ${f}, ${c}, ${NUTRITION_SOURCE})
            on conflict (ingredient_id) do update set kcal = excluded.kcal, protein_g = excluded.protein_g, fat_g = excluded.fat_g, carbs_g = excluded.carbs_g, source = excluded.source, updated_at = now()`;
        }
      }

      // Рецепты
      const slugs = new Set<string>();
      for (const r of RECIPES) {
        if (slugs.has(r.slug)) throw new Error(`duplicate slug ${r.slug}`);
        slugs.add(r.slug);
        for (const [name] of r.ing) if (!ingIds.has(name)) throw new Error(`${r.slug}: неизвестный ингредиент «${name}»`);
        const tags = [...new Set([...r.tags, ...(r.total <= 30 ? ["быстро"] : [])])];
        const searchText = normalize([r.title, r.description, ...r.ing.map((i) => i[0]), ...tags].join(" "));
        const [row] = await tx<{ id: string }[]>`
          insert into recipes (slug, title, description, category_code, cuisine, difficulty, active_minutes, total_minutes, base_servings, tags, tips, storage_notes, serving_notes, source, status, search_text, verified_at)
          values (${r.slug}, ${r.title}, ${r.description}, ${r.category}, ${r.cuisine}, ${r.difficulty}, ${r.active}, ${r.total}, ${r.servings}, ${tags}, ${r.tips ?? null}, ${r.storage ?? null}, ${r.serving ?? null}, ${RECIPE_SOURCE}, 'published', ${searchText}, null)
          on conflict (slug) do update set title = excluded.title, description = excluded.description, category_code = excluded.category_code, cuisine = excluded.cuisine,
            difficulty = excluded.difficulty, active_minutes = excluded.active_minutes, total_minutes = excluded.total_minutes, base_servings = excluded.base_servings,
            tags = excluded.tags, tips = excluded.tips, storage_notes = excluded.storage_notes, serving_notes = excluded.serving_notes, search_text = excluded.search_text, updated_at = now()
          returning id`;
        const rid = Number(row!.id);
        await tx`delete from recipe_ingredients where recipe_id = ${rid}`;
        await tx`delete from recipe_steps where recipe_id = ${rid}`;
        await tx`delete from recipe_equipment where recipe_id = ${rid}`;
        for (const [idx, [name, amount, unit, o]] of r.ing.entries())
          await tx`insert into recipe_ingredients (recipe_id, ingredient_id, amount, unit, note, is_optional, group_title, sort_order)
            values (${rid}, ${ingIds.get(name)!}, ${amount}, ${unit}, ${o?.note ?? null}, ${o?.opt ?? false}, ${o?.group ?? null}, ${idx})`;
        for (const [idx, s] of r.steps.entries()) {
          const [text, meta] = typeof s === "string" ? [s, {}] : s;
          await tx`insert into recipe_steps (recipe_id, position, text, timer_seconds, temperature_c) values (${rid}, ${idx + 1}, ${text}, ${meta.min ? meta.min * 60 : null}, ${meta.temp ?? null})`;
        }
        for (const e of r.equipment) await tx`insert into recipe_equipment (recipe_id, equipment_code) values (${rid}, ${e})`;
      }
      // Аллергены рецепта = объединение аллергенов всех (включая опциональные) ингредиентов — безопаснее.
      await tx`delete from recipe_allergens`;
      await tx`insert into recipe_allergens (recipe_id, allergen_code)
        select distinct ri.recipe_id, ia.allergen_code from recipe_ingredients ri join ingredient_allergens ia on ia.ingredient_id = ri.ingredient_id`;

      // Фото рецептов: файлы в public/recipes, лицензии свободные, атрибуция обязательна
      for (const ph of RECIPE_PHOTOS) {
        const [rec] = await tx<{ id: number }[]>`select id from recipes where slug = ${ph.slug}`;
        if (!rec) continue;
        const pathOnSite = `/recipes/${ph.slug}.webp`;
        await tx`delete from recipe_images where recipe_id = ${rec.id} and storage_path = ${pathOnSite}`;
        await tx`insert into recipe_images (recipe_id, storage_path, is_cover, license, author, source_url, license_url, width, height)
          values (${rec.id}, ${pathOnSite}, true, ${ph.license}, ${ph.author}, ${ph.sourceUrl}, ${ph.licenseUrl}, ${ph.width}, ${ph.height})`;
      }

      for (const [term, syn] of SYNONYMS) await tx`insert into search_synonyms (term, synonym) values (${term}, ${syn}) on conflict do nothing`;

      for (const s of STORES) {
        await tx`insert into stores (code, title, website_url, priority) values (${s.code}, ${s.title}, ${s.url}, ${s.priority})
          on conflict (code) do update set title = excluded.title, website_url = excluded.website_url, priority = excluded.priority`;
        await tx`insert into store_integrations (store_code, adapter, status, capabilities, notes)
          values (${s.code}, ${s.adapter}, 'not_configured', ${s.adapter === "link_out" ? ["link_out"] : []},
            ${s.adapter === "vkusvill_mcp" ? "Требуется доступ к MCP ВкусВилла (VKUSVILL_MCP_URL). Возможности подтверждаются проверкой из админки." : "Публичного API для корзины не найдено: список покупок + переход на сайт."})
          on conflict (store_code) do nothing`;
      }

      // Тарифы FoodRoll PRO (редактируются в админке)
      const TARIFFS = [
        { code: "pro_month", title: "PRO на месяц", stars: 199, days: 30, sub: true, sort: 1 },
        { code: "pro_quarter", title: "PRO на 3 месяца", stars: 499, days: 90, sub: false, sort: 2 },
        { code: "pro_year", title: "PRO на год", stars: 1499, days: 365, sub: false, sort: 3 },
      ];
      for (const t of TARIFFS)
        await tx`insert into tariffs (code, title, stars, period_days, is_subscription, sort_order) values (${t.code}, ${t.title}, ${t.stars}, ${t.days}, ${t.sub}, ${t.sort}) on conflict (code) do nothing`;

      const FLAGS = [
        ["ai_recognition", false, "Распознавание продуктов по фото/тексту/чеку (нужен OPENAI_API_KEY)"],
        ["payments", false, "Оплата FoodRoll PRO через Telegram Stars"],
        ["family", true, "Семейный режим"],
        ["store_vkusvill", false, "Корзина ВкусВилла через MCP (после проверки доступа)"],
        ["daily_notifications", true, "Ежедневные идеи блюд (только для тех, кто включил)"],
      ] as const;
      for (const [key, enabled, desc] of FLAGS)
        await tx`insert into feature_flags (key, enabled, description) values (${key}, ${enabled}, ${desc}) on conflict (key) do nothing`;

      await tx`insert into app_settings (key, value) values ('free_limits', ${tx.json({ menuDays: 3, aiPerDay: 3, favorites: 50 })}) on conflict (key) do nothing`;

      if (opts.demoPrices) {
        await tx`delete from regional_price_estimates where is_demo`;
        for (const [name, amount, unit, rub] of DEMO_PRICES) {
          const id = ingIds.get(name);
          if (!id) throw new Error(`demo price: неизвестный ингредиент ${name}`);
          if (UNIT_BY_SEED[name] !== unit) throw new Error(`demo price: единица ${unit} не совпадает с базовой для ${name}`);
          await tx`insert into regional_price_estimates (ingredient_id, region, package_amount, package_unit, price_kopecks, source, is_demo, observed_on)
            values (${id}, 'RU', ${amount}, ${unit}, ${rub * 100}, ${DEMO_PRICE_SOURCE}, true, ${DEMO_PRICE_DATE})`;
        }
      }
    });
    log(`seed: ${INGREDIENTS.length} ингредиентов, ${RECIPES.length} рецептов${opts.demoPrices ? `, ${DEMO_PRICES.length} демо-цен` : ""}`);
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL не задан");
  await seed(url, { demoPrices: process.argv.includes("--demo-prices") });
}
