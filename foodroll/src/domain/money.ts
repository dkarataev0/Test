/**
 * Денежные суммы — только целые копейки. Количества переводятся в целые «милли-единицы»,
 * чтобы пропорции считать в BigInt без float.
 */
export type Kopecks = number; // всегда целое

const SCALE = 1000n;
export function toMilli(x: number): bigint {
  if (!Number.isFinite(x) || x < 0) throw new RangeError(`bad quantity ${x}`);
  return BigInt(Math.round(x * 1000));
}

/** ceil(price * part / whole) в целых копейках. */
export function proportionalKopecks(priceKopecks: Kopecks, part: number, whole: number): Kopecks {
  assertKopecks(priceKopecks);
  const p = toMilli(part);
  const w = toMilli(whole);
  if (w === 0n) throw new RangeError("whole must be > 0");
  const num = BigInt(priceKopecks) * p;
  return Number((num + w - 1n) / w);
}

/** Сколько упаковок нужно купить, чтобы покрыть need. */
export function packagesNeeded(need: number, packageAmount: number): number {
  const n = toMilli(need);
  const p = toMilli(packageAmount);
  if (p === 0n) throw new RangeError("package must be > 0");
  if (n === 0n) return 0;
  return Number((n + p - 1n) / p);
}

export function leftoverAmount(need: number, packageAmount: number, packages: number): number {
  const rest = toMilli(packageAmount) * BigInt(packages) - toMilli(need);
  return Number(rest < 0n ? 0n : rest) / Number(SCALE);
}

export function assertKopecks(k: number): void {
  if (!Number.isSafeInteger(k) || k < 0) throw new RangeError(`kopecks must be a non-negative integer, got ${k}`);
}

export function sumKopecks(values: readonly Kopecks[]): Kopecks {
  let s = 0n;
  for (const v of values) { assertKopecks(v); s += BigInt(v); }
  return Number(s);
}

/** Делит сумму на n частей с округлением вверх (цена порции). */
export function divideKopecks(total: Kopecks, n: number): Kopecks {
  assertKopecks(total);
  if (!Number.isInteger(n) || n <= 0) throw new RangeError("n must be positive integer");
  return Number((BigInt(total) + BigInt(n) - 1n) / BigInt(n));
}

const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
export function formatRub(k: Kopecks): string {
  assertKopecks(k);
  return `${fmt.format(Number((BigInt(k) + 50n) / 100n))} ₽`;
}
