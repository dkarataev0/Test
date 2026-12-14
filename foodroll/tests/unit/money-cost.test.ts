import { describe, expect, it } from "vitest";
import { divideKopecks, formatRub, packagesNeeded, proportionalKopecks, sumKopecks } from "@/domain/money";
import { computeCost, type CostLineInput } from "@/domain/cost";
import { computeNutrition } from "@/domain/nutrition";

describe("money", () => {
  it("uses integer kopecks with ceil rounding", () => {
    expect(proportionalKopecks(8999, 300, 900)).toBe(3000);
    expect(proportionalKopecks(100, 1, 3)).toBe(34);
    expect(packagesNeeded(1100, 1000)).toBe(2);
    expect(packagesNeeded(0, 1000)).toBe(0);
    expect(divideKopecks(1000, 3)).toBe(334);
    expect(sumKopecks([1, 2, 3])).toBe(6);
  });
  it("rejects non-integer money", () => {
    expect(() => sumKopecks([1.5])).toThrow();
  });
  it("formats rubles", () => {
    expect(formatRub(12345)).toMatch(/^123\s₽$/);
  });
});

const price = (amount: number, unit: "g" | "ml" | "pcs", kop: number) => ({ packageAmount: amount, packageUnit: unit, priceKopecks: kop, source: "test", observedOn: "2026-12-01", isDemo: true });
const line = (o: Partial<CostLineInput>): CostLineInput => ({
  ingredientId: 1, name: "x", amount: 100, unit: "g", isOptional: false, isStaple: false,
  ingredient: { baseUnit: "g" }, price: null, pantry: undefined, ...o,
});

describe("cost", () => {
  it("separates used cost from whole-package purchase", () => {
    const r = computeCost([line({ amount: 300, price: price(1000, "g", 10000) })], 2);
    expect(r.usedCost).toBe(3000);
    expect(r.purchaseCost).toBe(10000);
    expect(r.perPortion).toBe(1500);
    expect(r.lines[0]!.leftoverBase).toBe(700);
    expect(r.isComplete).toBe(true);
  });
  it("subtracts what is already at home", () => {
    const r = computeCost([line({ amount: 300, price: price(250, "g", 5000), pantry: { status: "have", quantity: 100 } })], 1);
    expect(r.lines[0]!.status).toBe("partial");
    expect(r.lines[0]!.packages).toBe(1);
    expect(r.purchaseCost).toBe(5000);
  });
  it("marks unknown quantity as have-but-uncertain", () => {
    const r = computeCost([line({ pantry: { status: "unknown", quantity: null }, price: price(1000, "g", 100) })], 1);
    expect(r.lines[0]!.status).toBe("have");
    expect(r.lines[0]!.pantryUncertain).toBe(true);
  });
  it("is incomplete when some prices are missing and never invents them", () => {
    const r = computeCost([line({ price: price(1000, "g", 10000) }), line({ ingredientId: 2 })], 1);
    expect(r.isComplete).toBe(false);
    expect(r.unpricedLines).toBe(1);
    expect(r.lines[1]!.usedCost).toBeNull();
  });
  it("does not mix units without a coefficient", () => {
    const r = computeCost([line({ unit: "pcs", amount: 2, ingredient: { baseUnit: "g" }, price: price(1000, "g", 100) })], 1);
    expect(r.lines[0]!.status).toBe("unknown_unit");
    expect(r.lines[0]!.usedCost).toBeNull();
  });
  it("excludes staples and optional items from the total", () => {
    const r = computeCost([line({ isStaple: true, price: price(1000, "g", 100) }), line({ isOptional: true, price: price(1000, "g", 100) })], 1);
    expect(r.usedCost).toBe(0);
    expect(r.counts.optional).toBe(1);
  });
});

describe("nutrition", () => {
  it("computes per portion and flags missing data", () => {
    const r = computeNutrition([
      { amount: 200, unit: "g", isOptional: false, ingredient: { baseUnit: "g" }, per100: { kcal: 100, protein: 10, fat: 5, carbs: 1 } },
      { amount: 1, unit: "pcs", isOptional: false, ingredient: { baseUnit: "pcs" }, per100: null },
    ], 2);
    expect(r.perPortion.kcal).toBe(100);
    expect(r.isComplete).toBe(false);
    expect(r.coverage).toBe(0.5);
  });
});
