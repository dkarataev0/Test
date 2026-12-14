import "server-only";
import { db } from "./db";
import { proUntil } from "./repo/users";

export interface FreeLimits { menuDays: number; aiPerDay: number; favorites: number }
const DEFAULT: FreeLimits = { menuDays: 3, aiPerDay: 3, favorites: 50 };

export async function freeLimits(): Promise<FreeLimits> {
  const [r] = await db()<{ value: Partial<FreeLimits> }[]>`select value from app_settings where key = 'free_limits'`;
  return { ...DEFAULT, ...(r?.value ?? {}) };
}

/** Лимиты действуют, только если платежи включены флагом: без возможности купить PRO ограничивать нечестно. */
export async function limitsFor(userId: number): Promise<{ isPro: boolean; proUntil: string | null; limits: FreeLimits | null }> {
  const [until, [flag]] = await Promise.all([proUntil(userId), db()<{ enabled: boolean }[]>`select enabled from feature_flags where key = 'payments'`]);
  const isPro = until !== null;
  const limits = isPro || !flag?.enabled ? null : await freeLimits();
  return { isPro, proUntil: until?.toISOString() ?? null, limits };
}
