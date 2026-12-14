import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export function rub(kopecks: number | null | undefined): string {
  if (kopecks === null || kopecks === undefined) return "—";
  const r = Number((BigInt(kopecks) + 50n) / 100n);
  return `${new Intl.NumberFormat("ru-RU").format(r)} ₽`;
}

export function minutes(m: number): string {
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} ч ${r} мин` : `${h} ч`;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export function todayIso(tz?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const UNIT: Record<string, string> = { g: "г", ml: "мл", pcs: "шт.", kg: "кг", l: "л" };
export function qty(amount: number | null, unit: string | null): string {
  if (amount === null) return "";
  if (unit === "g" && amount >= 1000) return `${(amount / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} кг`;
  if (unit === "ml" && amount >= 1000) return `${(amount / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} л`;
  const n = amount.toLocaleString("ru-RU", { maximumFractionDigits: unit === "pcs" ? 2 : amount < 10 ? 1 : 0 });
  return unit ? `${n} ${UNIT[unit] ?? unit}` : n;
}
