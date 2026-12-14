import { toGrams, type RecipeUnit, type UnitIngredient } from "./units";

export interface Per100 { kcal: number; protein: number; fat: number; carbs: number }
export interface NutritionInput { amount: number | null; unit: RecipeUnit; isOptional: boolean; ingredient: UnitIngredient; per100: Per100 | null }
export interface NutritionResult { perPortion: Per100; total: Per100; coverage: number; isComplete: boolean }

/** КБЖУ считается из данных по ингредиентам. Если части данных нет — coverage < 1 и результат помечается неполным. */
export function computeNutrition(items: readonly NutritionInput[], servings: number): NutritionResult {
  const total: Per100 = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  let counted = 0;
  let relevant = 0;
  for (const it of items) {
    if (it.isOptional || it.amount === null) continue;
    relevant++;
    const g = toGrams(it.amount, it.unit, it.ingredient);
    if (g === null || !it.per100) continue;
    counted++;
    const k = g / 100;
    total.kcal += it.per100.kcal * k;
    total.protein += it.per100.protein * k;
    total.fat += it.per100.fat * k;
    total.carbs += it.per100.carbs * k;
  }
  const r = (x: number) => Math.round(x);
  const per = (x: number) => Math.round((x / servings) * 10) / 10;
  return {
    total: { kcal: r(total.kcal), protein: r(total.protein), fat: r(total.fat), carbs: r(total.carbs) },
    perPortion: { kcal: r(total.kcal / servings), protein: per(total.protein), fat: per(total.fat), carbs: per(total.carbs) },
    coverage: relevant === 0 ? 1 : counted / relevant,
    isComplete: counted === relevant,
  };
}
