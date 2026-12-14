import type { RecipeUnit } from "./units";

/**
 * Пересчёт количества ингредиента на другое число порций.
 * Время и температура НЕ масштабируются — это свойство шага, а не ингредиента.
 */
export function scaleAmount(amount: number | null, unit: RecipeUnit, baseServings: number, targetServings: number): number | null {
  if (amount === null || unit === "to_taste" || unit === "pinch") return amount;
  if (baseServings <= 0 || targetServings <= 0) throw new RangeError("servings must be positive");
  const raw = (amount * targetServings) / baseServings;
  return roundForUnit(raw, unit);
}

/** Округление до осмысленной кухонной точности. */
export function roundForUnit(value: number, unit: RecipeUnit): number {
  switch (unit) {
    case "pcs":
    case "tsp":
    case "tbsp":
    case "cup":
      return Math.max(0.25, Math.round(value * 4) / 4); // четверти: ½ яйца, ¾ ст. л.
    case "kg":
    case "l":
      return Math.round(value * 100) / 100;
    default:
      if (value < 10) return Math.round(value * 10) / 10;
      if (value < 100) return Math.round(value);
      return Math.round(value / 5) * 5;
  }
}

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 20;
export function clampServings(n: number): number {
  return Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(n)));
}
