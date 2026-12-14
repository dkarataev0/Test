/**
 * Единицы измерения и нормализация количеств.
 * Внутри всё хранится в «базовой единице» ингредиента: g, ml или pcs.
 * Перевод между массой, объёмом и штуками выполняется только при наличии
 * подтверждённого коэффициента (grams_per_ml, grams_per_piece). Иначе — null.
 */
export type BaseUnit = "g" | "ml" | "pcs";
export type RecipeUnit = "g" | "kg" | "ml" | "l" | "pcs" | "tsp" | "tbsp" | "cup" | "pinch" | "to_taste";

export const RECIPE_UNITS: readonly RecipeUnit[] = ["g", "kg", "ml", "l", "pcs", "tsp", "tbsp", "cup", "pinch", "to_taste"];

export interface UnitIngredient {
  baseUnit: BaseUnit;
  gramsPerPiece?: number | null;
  gramsPerMl?: number | null;
}

/** Объём бытовых мер в мл (ГОСТ-независимые общепринятые значения: ч. л. 5 мл, ст. л. 15 мл, стакан 200 мл). */
const VOLUME_ML: Partial<Record<RecipeUnit, number>> = { ml: 1, l: 1000, tsp: 5, tbsp: 15, cup: 200 };
const MASS_G: Partial<Record<RecipeUnit, number>> = { g: 1, kg: 1000 };

export function unitKind(unit: RecipeUnit): BaseUnit | null {
  if (unit in MASS_G) return "g";
  if (unit in VOLUME_ML) return "ml";
  if (unit === "pcs") return "pcs";
  return null; // pinch, to_taste — не считаются
}

/** Переводит количество в базовую единицу ингредиента. null — перевод невозможен без коэффициента. */
export function toBase(amount: number, unit: RecipeUnit, ing: UnitIngredient): number | null {
  const kind = unitKind(unit);
  if (kind === null || !Number.isFinite(amount) || amount < 0) return null;
  const inKind = kind === "g" ? amount * MASS_G[unit]! : kind === "ml" ? amount * VOLUME_ML[unit]! : amount;
  if (kind === ing.baseUnit) return inKind;

  const gpp = ing.gramsPerPiece ?? null;
  const gpm = ing.gramsPerMl ?? null;
  // в граммы
  let grams: number | null = null;
  if (kind === "g") grams = inKind;
  else if (kind === "ml" && gpm) grams = inKind * gpm;
  else if (kind === "pcs" && gpp) grams = inKind * gpp;
  if (grams === null) return null;

  if (ing.baseUnit === "g") return grams;
  if (ing.baseUnit === "ml") return gpm ? grams / gpm : null;
  return gpp ? grams / gpp : null;
}

/** Масса в граммах (для КБЖУ). */
export function toGrams(amount: number, unit: RecipeUnit, ing: UnitIngredient): number | null {
  const base = toBase(amount, unit, ing);
  if (base === null) return null;
  if (ing.baseUnit === "g") return base;
  if (ing.baseUnit === "ml") return ing.gramsPerMl ? base * ing.gramsPerMl : null;
  return ing.gramsPerPiece ? base * ing.gramsPerPiece : null;
}

const UNIT_LABEL: Record<RecipeUnit, string> = {
  g: "г", kg: "кг", ml: "мл", l: "л", pcs: "шт.", tsp: "ч. л.", tbsp: "ст. л.", cup: "стак.", pinch: "щепотка", to_taste: "по вкусу",
};
export const unitLabel = (u: RecipeUnit | BaseUnit): string => UNIT_LABEL[u];

const FRACTIONS: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };

/** Человекочитаемое количество: 1½ шт., 250 г, 1,2 кг. */
export function formatAmount(amount: number | null, unit: RecipeUnit | BaseUnit): string {
  if (unit === "to_taste") return "по вкусу";
  if (amount === null) return unitLabel(unit);
  let a = amount;
  let u: RecipeUnit | BaseUnit = unit;
  if (u === "g" && a >= 1000) { a /= 1000; u = "kg"; }
  if (u === "ml" && a >= 1000) { a /= 1000; u = "l"; }
  const whole = Math.floor(a);
  const frac = Math.round((a - whole) * 4) / 4;
  let num: string;
  if ((u === "pcs" || u === "tsp" || u === "tbsp" || u === "cup") && FRACTIONS[String(frac)]) {
    num = `${whole > 0 ? whole : ""}${FRACTIONS[String(frac)]}`;
  } else if (frac === 1) {
    num = String(whole + 1);
  } else {
    const digits = a >= 100 ? 0 : a >= 10 ? 0 : 1;
    num = a.toFixed(digits).replace(/\.0$/, "").replace(".", ",");
  }
  return `${num} ${unitLabel(u)}`;
}
