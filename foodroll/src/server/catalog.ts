import { AI_ILLUSTRATION_LICENSE } from "@/domain/images";
import "server-only";
import { db } from "./db";
import { computeCost, type PriceEstimate } from "@/domain/cost";
import { computeNutrition, type Per100 } from "@/domain/nutrition";
import { buildIndex, type SearchDoc } from "@/domain/search";
import type { BaseUnit, RecipeUnit } from "@/domain/units";
import type { Candidate } from "@/domain/recommend";

export interface CatalogIngredient {
  ingredientId: number;
  name: string;
  amount: number | null;
  unit: RecipeUnit;
  note: string | null;
  isOptional: boolean;
  isStaple: boolean;
  group: string | null;
  shopCategory: string;
  baseUnit: BaseUnit;
  gramsPerPiece: number | null;
  gramsPerMl: number | null;
  per100: Per100 | null;
  price: PriceEstimate | null;
  isVegetarian: boolean;
  isVegan: boolean;
  containsPork: boolean;
}

export interface CatalogRecipe {
  id: number;
  slug: string;
  title: string;
  description: string;
  category: string;
  cuisine: string | null;
  difficulty: number;
  activeMinutes: number;
  totalMinutes: number;
  baseServings: number;
  tags: string[];
  allergens: string[];
  equipment: string[];
  isAiGenerated: boolean;
  source: string;
  coverPath: string | null;
  coverCredit: CoverCredit | null;
  ingredients: CatalogIngredient[];
  kcalPerPortion: number | null;
  nutritionComplete: boolean;
  costPerPortion: number | null;   // копейки, при базовом числе порций, без учёта холодильника
  costComplete: boolean;
  hasDemoPrices: boolean;
}

interface Cache { at: number; recipes: CatalogRecipe[]; byId: Map<number, CatalogRecipe>; bySlug: Map<string, CatalogRecipe>; index: ReturnType<typeof buildIndex>; synonyms: Map<string, string[]> }
const g = globalThis as unknown as { __catalog?: Cache; __catalogLoading?: Promise<Cache> };
const TTL_MS = 60_000;

export function invalidateCatalog(): void { g.__catalog = undefined; }

export async function catalog(): Promise<Cache> {
  if (g.__catalog && Date.now() - g.__catalog.at < TTL_MS) return g.__catalog;
  g.__catalogLoading ??= load().finally(() => { g.__catalogLoading = undefined; });
  g.__catalog = await g.__catalogLoading;
  return g.__catalog;
}

async function load(): Promise<Cache> {
  const sql = db();
  const [recipes, ings, allergens, equipment, prices, synonyms, covers] = await Promise.all([
    sql<{ id: number; slug: string; title: string; description: string; category_code: string; cuisine: string | null; difficulty: number; active_minutes: number; total_minutes: number; base_servings: number; tags: string[]; is_ai_generated: boolean; source: string }[]>`
      select id, slug, title, description, category_code, cuisine, difficulty, active_minutes, total_minutes, base_servings, tags, is_ai_generated, source
      from recipes where status = 'published' order by id`,
    sql<{ recipe_id: number; ingredient_id: number; name: string; amount: number | null; unit: RecipeUnit; note: string | null; is_optional: boolean; group_title: string | null; is_pantry_staple: boolean; shop_category: string; base_unit: BaseUnit; grams_per_piece: number | null; grams_per_ml: number | null; kcal: number | null; protein_g: number | null; fat_g: number | null; carbs_g: number | null; is_vegetarian: boolean; is_vegan: boolean; contains_pork: boolean }[]>`
      select ri.recipe_id, ri.ingredient_id, i.name, ri.amount, ri.unit, ri.note, ri.is_optional, ri.group_title, i.is_pantry_staple, i.shop_category, i.base_unit,
             i.grams_per_piece, i.grams_per_ml, n.kcal, n.protein_g, n.fat_g, n.carbs_g, i.is_vegetarian, i.is_vegan, i.contains_pork
      from recipe_ingredients ri join ingredients i on i.id = ri.ingredient_id left join nutrition_facts n on n.ingredient_id = i.id
      join recipes r on r.id = ri.recipe_id and r.status = 'published'
      order by ri.recipe_id, ri.sort_order`,
    sql<{ recipe_id: number; allergen_code: string }[]>`select recipe_id, allergen_code from recipe_allergens`,
    sql<{ recipe_id: number; equipment_code: string }[]>`select recipe_id, equipment_code from recipe_equipment`,
    bestPrices(),
    sql<{ term: string; synonym: string }[]>`select term, synonym from search_synonyms`,
    sql<{ recipe_id: number; storage_path: string; license: string; author: string | null; source_url: string | null; license_url: string | null }[]>`select distinct on (recipe_id) recipe_id, storage_path, license, author, source_url, license_url from recipe_images order by recipe_id, is_cover desc, id`,
  ]);

  const ingByRecipe = new Map<number, CatalogIngredient[]>();
  for (const r of ings) {
    const list = ingByRecipe.get(r.recipe_id) ?? [];
    list.push({
      ingredientId: r.ingredient_id, name: r.name, amount: r.amount, unit: r.unit, note: r.note, isOptional: r.is_optional, isStaple: r.is_pantry_staple,
      group: r.group_title, shopCategory: r.shop_category, baseUnit: r.base_unit, gramsPerPiece: r.grams_per_piece, gramsPerMl: r.grams_per_ml,
      per100: r.kcal === null ? null : { kcal: r.kcal, protein: r.protein_g!, fat: r.fat_g!, carbs: r.carbs_g! },
      price: prices.get(r.ingredient_id) ?? null, isVegetarian: r.is_vegetarian, isVegan: r.is_vegan, containsPork: r.contains_pork,
    });
    ingByRecipe.set(r.recipe_id, list);
  }
  const group = <T extends { recipe_id: number }>(rows: T[], f: (r: T) => string) => {
    const m = new Map<number, string[]>();
    for (const r of rows) m.set(r.recipe_id, [...(m.get(r.recipe_id) ?? []), f(r)]);
    return m;
  };
  const algMap = group(allergens, (r) => r.allergen_code);
  const eqMap = group(equipment, (r) => r.equipment_code);
  const coverMap = new Map(covers.map((c) => [c.recipe_id, c.storage_path]));
  const creditMap = new Map(covers.map((c) => [c.recipe_id, { author: c.author, license: c.license, licenseUrl: c.license_url, sourceUrl: c.source_url }]));

  const list: CatalogRecipe[] = recipes.map((r) => {
    const ingredients = ingByRecipe.get(r.id) ?? [];
    const cost = computeCost(ingredients.map((i) => ({
      ingredientId: i.ingredientId, name: i.name, amount: i.amount, unit: i.unit, isOptional: i.isOptional, isStaple: i.isStaple,
      ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, price: i.price, pantry: undefined,
    })), r.base_servings);
    const nutrition = computeNutrition(ingredients.map((i) => ({
      amount: i.amount, unit: i.unit, isOptional: i.isOptional, ingredient: { baseUnit: i.baseUnit, gramsPerPiece: i.gramsPerPiece, gramsPerMl: i.gramsPerMl }, per100: i.per100,
    })), r.base_servings);
    return {
      id: r.id, slug: r.slug, title: r.title, description: r.description, category: r.category_code, cuisine: r.cuisine, difficulty: r.difficulty,
      activeMinutes: r.active_minutes, totalMinutes: r.total_minutes, baseServings: r.base_servings, tags: r.tags, isAiGenerated: r.is_ai_generated, source: r.source,
      allergens: algMap.get(r.id) ?? [], equipment: eqMap.get(r.id) ?? [], coverPath: coverMap.get(r.id) ?? null, coverCredit: creditMap.get(r.id) ?? null, ingredients,
      kcalPerPortion: nutrition.coverage >= 0.8 ? nutrition.perPortion.kcal : null, nutritionComplete: nutrition.isComplete,
      costPerPortion: cost.perPortion, costComplete: cost.isComplete, hasDemoPrices: cost.hasDemoPrices,
    };
  });

  const syn = new Map<string, string[]>();
  for (const s of synonyms) syn.set(s.term, [...(syn.get(s.term) ?? []), s.synonym]);
  const docs: SearchDoc[] = list.map((r) => ({ id: r.id, title: r.title, ingredients: r.ingredients.map((i) => i.name), tags: [...r.tags, r.cuisine ?? ""], category: r.category }));
  return {
    at: Date.now(), recipes: list, byId: new Map(list.map((r) => [r.id, r])), bySlug: new Map(list.map((r) => [r.slug, r])),
    index: buildIndex(docs), synonyms: syn,
  };
}

/** Лучшая известная цена: свежая непроверенная демо-цена используется, только если нет настоящей. */
async function bestPrices(): Promise<Map<number, PriceEstimate>> {
  const rows = await db()<{ ingredient_id: number; package_amount: number; package_unit: BaseUnit; price_kopecks: number; source: string; observed_on: Date; is_demo: boolean }[]>`
    select distinct on (ingredient_id) ingredient_id, package_amount, package_unit, price_kopecks, source, observed_on, is_demo
    from regional_price_estimates order by ingredient_id, is_demo asc, observed_on desc`;
  return new Map(rows.map((r) => [r.ingredient_id, {
    packageAmount: r.package_amount, packageUnit: r.package_unit, priceKopecks: r.price_kopecks, source: r.source,
    observedOn: r.observed_on.toISOString().slice(0, 10), isDemo: r.is_demo,
  }]));
}

export function toCandidate(r: CatalogRecipe): Candidate {
  const req = r.ingredients.filter((i) => !i.isOptional && !i.isStaple);
  return {
    id: r.id, category: r.category, totalMinutes: r.totalMinutes, activeMinutes: r.activeMinutes, difficulty: r.difficulty, allergens: r.allergens,
    ingredientIds: req.map((i) => i.ingredientId), equipment: r.equipment,
    isVegetarian: r.ingredients.every((i) => i.isVegetarian), isVegan: r.ingredients.every((i) => i.isVegan), containsPork: r.ingredients.some((i) => i.containsPork),
    costPerPortion: r.costPerPortion, tags: r.tags,
  };
}

export interface CoverCredit { author: string | null; license: string; licenseUrl: string | null; sourceUrl: string | null }

export interface RecipeCard {
  id: number; slug: string; title: string; description: string; category: string; totalMinutes: number; difficulty: number; baseServings: number;
  tags: string[]; allergens: string[]; kcalPerPortion: number | null; costPerPortion: number | null; costComplete: boolean; hasDemoPrices: boolean;
  isAiGenerated: boolean; coverPath: string | null; coverIsAi: boolean; ingredientCount: number;
}
export function toCard(r: CatalogRecipe): RecipeCard {
  return {
    id: r.id, slug: r.slug, title: r.title, description: r.description, category: r.category, totalMinutes: r.totalMinutes, difficulty: r.difficulty,
    baseServings: r.baseServings, tags: r.tags, allergens: r.allergens, kcalPerPortion: r.kcalPerPortion, costPerPortion: r.costPerPortion,
    costComplete: r.costComplete, hasDemoPrices: r.hasDemoPrices, isAiGenerated: r.isAiGenerated, coverPath: r.coverPath,
    coverIsAi: r.coverCredit?.license === AI_ILLUSTRATION_LICENSE,
    ingredientCount: r.ingredients.filter((i) => !i.isStaple).length,
  };
}
