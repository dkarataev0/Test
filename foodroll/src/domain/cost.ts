import { divideKopecks, leftoverAmount, packagesNeeded, proportionalKopecks, sumKopecks, type Kopecks } from "./money";
import { toBase, type BaseUnit, type RecipeUnit, type UnitIngredient } from "./units";

export interface PriceEstimate {
  packageAmount: number;
  packageUnit: BaseUnit;
  priceKopecks: Kopecks;
  source: string;
  observedOn: string; // ISO date
  isDemo: boolean;
}

export type PantryState = { status: "have" | "low" | "none" | "unknown"; quantity: number | null } | undefined;

export interface CostLineInput {
  ingredientId: number;
  name: string;
  amount: number | null;
  unit: RecipeUnit;
  isOptional: boolean;
  isStaple: boolean;
  ingredient: UnitIngredient;
  price: PriceEstimate | null;
  pantry: PantryState;
}

export type LineStatus = "have" | "partial" | "buy" | "optional" | "staple" | "unknown_unit";

export interface CostLine {
  ingredientId: number;
  name: string;
  status: LineStatus;
  needBase: number | null;            // сколько нужно в базовых единицах
  missingBase: number | null;         // сколько не хватает
  baseUnit: BaseUnit;
  usedCost: Kopecks | null;           // стоимость использованного количества
  packages: number | null;            // сколько упаковок купить
  purchaseCost: Kopecks | null;       // стоимость покупки целыми упаковками
  leftoverBase: number | null;        // что останется после покупки
  price: PriceEstimate | null;
  pantryUncertain: boolean;           // «есть», но количество неизвестно
}

export interface CostSummary {
  lines: CostLine[];
  usedCost: Kopecks;                  // по всем строкам с ценой
  perPortion: Kopecks | null;
  purchaseCost: Kopecks;              // недостающее, целыми упаковками
  pricedLines: number;
  unpricedLines: number;              // нет цены → итог неполный
  isComplete: boolean;
  hasDemoPrices: boolean;
  sources: { source: string; observedOn: string; isDemo: boolean }[];
  counts: { have: number; buy: number; optional: number };
}

function sufficient(pantry: PantryState, need: number | null): { missing: number | null; status: "have" | "partial" | "buy"; uncertain: boolean } {
  if (!pantry || pantry.status === "none") return { missing: need, status: "buy", uncertain: false };
  if (pantry.quantity === null || need === null) {
    // «есть»/«заканчивается»/«неизвестно» без количества — считаем, что есть, но помечаем.
    return { missing: 0, status: "have", uncertain: true };
  }
  if (pantry.quantity >= need) return { missing: 0, status: "have", uncertain: false };
  return { missing: need - pantry.quantity, status: pantry.quantity > 0 ? "partial" : "buy", uncertain: false };
}

export function computeCost(inputs: readonly CostLineInput[], servings: number): CostSummary {
  const lines: CostLine[] = [];
  for (const i of inputs) {
    const needBase = i.amount === null ? null : toBase(i.amount, i.unit, i.ingredient);
    const base: CostLine = {
      ingredientId: i.ingredientId, name: i.name, status: "buy", needBase, missingBase: needBase, baseUnit: i.ingredient.baseUnit,
      usedCost: null, packages: null, purchaseCost: null, leftoverBase: null, price: i.price, pantryUncertain: false,
    };
    if (i.isStaple || i.unit === "to_taste" || i.unit === "pinch") { lines.push({ ...base, status: "staple", missingBase: 0 }); continue; }
    if (needBase === null) { lines.push({ ...base, status: "unknown_unit" }); continue; }

    const s = sufficient(i.pantry, needBase);
    const status: LineStatus = i.isOptional && s.status !== "have" ? "optional" : s.status;
    const line: CostLine = { ...base, status, missingBase: s.missing, pantryUncertain: s.uncertain };

    const p = i.price;
    if (p && p.packageUnit === i.ingredient.baseUnit) {
      line.usedCost = proportionalKopecks(p.priceKopecks, needBase, p.packageAmount);
      if (s.missing && s.missing > 0 && status !== "optional") {
        line.packages = packagesNeeded(s.missing, p.packageAmount);
        line.purchaseCost = p.priceKopecks * line.packages;
        line.leftoverBase = leftoverAmount(s.missing, p.packageAmount, line.packages);
      } else {
        line.packages = 0; line.purchaseCost = 0;
      }
    }
    lines.push(line);
  }

  const relevant = lines.filter((l) => l.status !== "staple" && l.status !== "optional");
  const priced = relevant.filter((l) => l.usedCost !== null);
  const usedCost = sumKopecks(priced.map((l) => l.usedCost!));
  const purchaseCost = sumKopecks(priced.map((l) => l.purchaseCost ?? 0));
  const srcMap = new Map<string, { source: string; observedOn: string; isDemo: boolean }>();
  for (const l of priced) if (l.price) srcMap.set(`${l.price.source}|${l.price.observedOn}`, { source: l.price.source, observedOn: l.price.observedOn, isDemo: l.price.isDemo });

  return {
    lines,
    usedCost,
    perPortion: priced.length > 0 ? divideKopecks(usedCost, servings) : null,
    purchaseCost,
    pricedLines: priced.length,
    unpricedLines: relevant.length - priced.length,
    isComplete: relevant.length > 0 && priced.length === relevant.length,
    hasDemoPrices: priced.some((l) => l.price?.isDemo),
    sources: [...srcMap.values()],
    counts: {
      have: lines.filter((l) => l.status === "have" || l.status === "staple").length,
      buy: lines.filter((l) => l.status === "buy" || l.status === "partial" || l.status === "unknown_unit").length,
      optional: lines.filter((l) => l.status === "optional").length,
    },
  };
}
