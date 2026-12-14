import { describe, expect, it } from "vitest";
import { formatAmount, toBase, toGrams } from "@/domain/units";
import { clampServings, scaleAmount } from "@/domain/scaling";

const flour = { baseUnit: "g" as const, gramsPerMl: 0.53 };
const egg = { baseUnit: "pcs" as const, gramsPerPiece: 55 };
const milk = { baseUnit: "ml" as const, gramsPerMl: 1.03 };
const onion = { baseUnit: "pcs" as const }; // без коэффициента

describe("units", () => {
  it("converts within one kind", () => {
    expect(toBase(1.5, "kg", flour)).toBe(1500);
    expect(toBase(2, "tbsp", milk)).toBe(30);
    expect(toBase(1, "cup", milk)).toBe(200);
  });
  it("converts across kinds only with a coefficient", () => {
    expect(toBase(100, "ml", flour)).toBeCloseTo(53);
    expect(toBase(110, "g", egg)).toBe(2);
    expect(toBase(200, "g", onion)).toBeNull();
    expect(toBase(1, "pcs", flour)).toBeNull();
  });
  it("ignores to_taste and pinch", () => {
    expect(toBase(1, "pinch", flour)).toBeNull();
    expect(toGrams(2, "pcs", egg)).toBe(110);
  });
  it("formats amounts in Russian", () => {
    expect(formatAmount(1.5, "pcs")).toBe("1½ шт.");
    expect(formatAmount(1250, "g")).toBe("1,3 кг");
    expect(formatAmount(250, "g")).toBe("250 г");
    expect(formatAmount(null, "to_taste")).toBe("по вкусу");
  });
});

describe("scaling", () => {
  it("scales amounts proportionally", () => {
    expect(scaleAmount(300, "g", 2, 4)).toBe(600);
    expect(scaleAmount(3, "pcs", 4, 2)).toBe(1.5);
    expect(scaleAmount(1, "pcs", 4, 1)).toBe(0.25);
  });
  it("does not scale to-taste amounts", () => {
    expect(scaleAmount(null, "to_taste", 2, 8)).toBeNull();
  });
  it("rounds to kitchen precision", () => {
    expect(scaleAmount(333, "g", 3, 1)).toBe(110);
    expect(scaleAmount(50, "g", 3, 1)).toBe(17);
    expect(scaleAmount(1000, "g", 3, 1)).toBe(335);
  });
  it("clamps servings", () => {
    expect(clampServings(0)).toBe(1);
    expect(clampServings(99)).toBe(20);
  });
});
