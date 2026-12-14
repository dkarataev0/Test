import { toBase, type BaseUnit, type RecipeUnit, type UnitIngredient } from "./units";

export interface NeedLine {
  ingredientId: number;
  name: string;
  shopCategory: string;
  amount: number | null;
  unit: RecipeUnit;
  ingredient: UnitIngredient;
  isStaple: boolean;
  isOptional: boolean;
  recipeId: number;
}

export interface AggregatedLine {
  ingredientId: number;
  name: string;
  shopCategory: string;
  amount: number | null;
  unit: BaseUnit | RecipeUnit;
  recipeIds: number[];
}

/**
 * Сводит ингредиенты из нескольких рецептов в один список.
 * Одинаковые продукты складываются в базовой единице; то, что не переводится
 * без коэффициента, остаётся отдельной строкой (не смешиваем граммы и штуки).
 * Учитывает холодильник: вычитает известное количество, пропускает «есть» без количества.
 */
export function aggregate(
  lines: readonly NeedLine[],
  pantry: ReadonlyMap<number, { status: string; quantity: number | null }>,
  opts: { includeStaples?: boolean; includeOptional?: boolean } = {},
): AggregatedLine[] {
  const byKey = new Map<string, AggregatedLine>();
  for (const l of lines) {
    if (l.isStaple && !opts.includeStaples) continue;
    if (l.isOptional && !opts.includeOptional) continue;
    const base = l.amount === null ? null : toBase(l.amount, l.unit, l.ingredient);
    const unit: BaseUnit | RecipeUnit = base === null ? l.unit : l.ingredient.baseUnit;
    const key = `${l.ingredientId}|${unit}`;
    const cur = byKey.get(key);
    if (cur) {
      if (cur.amount !== null && (base ?? l.amount) !== null) cur.amount += (base ?? l.amount)!;
      else cur.amount = null;
      if (!cur.recipeIds.includes(l.recipeId)) cur.recipeIds.push(l.recipeId);
    } else {
      byKey.set(key, { ingredientId: l.ingredientId, name: l.name, shopCategory: l.shopCategory, amount: base ?? l.amount, unit, recipeIds: [l.recipeId] });
    }
  }
  const out: AggregatedLine[] = [];
  for (const a of byKey.values()) {
    const p = pantry.get(a.ingredientId);
    if (p && p.status !== "none") {
      if (p.quantity === null || a.amount === null) continue;       // есть, количество неизвестно — не покупаем
      if (a.unit === "g" || a.unit === "ml" || a.unit === "pcs") {
        const rest = a.amount - p.quantity;
        if (rest <= 0) continue;
        a.amount = Math.round(rest * 100) / 100;
      }
    }
    out.push(a);
  }
  return out.sort((x, y) => x.shopCategory.localeCompare(y.shopCategory, "ru") || x.name.localeCompare(y.name, "ru"));
}

export const SHOP_CATEGORIES: Record<string, string> = {
  vegetables: "Овощи и зелень",
  fruits: "Фрукты и ягоды",
  meat: "Мясо и птица",
  fish: "Рыба и морепродукты",
  dairy: "Молочное и яйца",
  grocery: "Бакалея",
  bakery: "Хлеб и выпечка",
  frozen: "Заморозка",
  spices: "Специи и соусы",
  drinks: "Напитки",
  other: "Другое",
};
