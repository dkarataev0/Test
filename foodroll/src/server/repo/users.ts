import "server-only";
import { z } from "zod";
import { db } from "../db";
import { ALLERGENS, CATEGORIES, DIETS, EQUIPMENT, MODES } from "@/domain/categories";

const codes = <T extends readonly { code: string }[]>(list: T) => z.enum(list.map((x) => x.code) as [string, ...string[]]);

export const preferencesSchema = z.object({
  city: z.string().trim().max(80).nullable().optional(),
  peopleCount: z.number().int().min(1).max(20).optional(),
  favoriteCategories: z.array(codes(CATEGORIES)).max(12).optional(),
  dislikedIngredients: z.array(z.number().int().positive()).max(100).optional(),
  allergens: z.array(codes(ALLERGENS)).max(20).optional(),
  diets: z.array(codes(DIETS)).max(5).optional(),
  budgetPerPortionRub: z.number().int().min(30).max(5000).nullable().optional(),
  maxCookMinutes: z.number().int().min(5).max(600).nullable().optional(),
  equipment: z.array(codes(EQUIPMENT)).max(10).optional(),
  preferredStores: z.array(z.string().max(32)).max(15).optional(),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export const settingsSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  timezone: z.string().max(64).optional(),
  haptics: z.boolean().optional(),
  sound: z.boolean().optional(),
  modes: z.array(codes(MODES)).max(8).optional(),
  notifyDailyIdea: z.boolean().optional(),
  notifyDailyTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  notifyShopping: z.boolean().optional(),
  notifyFamily: z.boolean().optional(),
  botCanWrite: z.boolean().optional(),
});

export interface Preferences {
  city: string | null; peopleCount: number; favoriteCategories: string[]; dislikedIngredients: number[]; allergens: string[]; diets: string[];
  budgetPerPortionRub: number | null; maxCookMinutes: number | null; equipment: string[]; preferredStores: string[];
}
export interface Settings {
  theme: "light" | "dark" | "system"; timezone: string; haptics: boolean; sound: boolean; modes: string[];
  notifyDailyIdea: boolean; notifyDailyTime: string | null; notifyShopping: boolean; notifyFamily: boolean; botCanWrite: boolean;
}

export async function getPreferences(userId: number): Promise<Preferences> {
  const [p] = await db()<{ city: string | null; people_count: number; favorite_categories: string[]; disliked_ingredients: number[]; allergens: string[]; diets: string[]; budget_per_portion_kopecks: number | null; max_cook_minutes: number | null; equipment: string[]; preferred_stores: string[] }[]>`
    select * from user_preferences where user_id = ${userId}`;
  if (!p) throw new Error("preferences missing");
  return {
    city: p.city, peopleCount: p.people_count, favoriteCategories: p.favorite_categories, dislikedIngredients: p.disliked_ingredients.map(Number),
    allergens: p.allergens, diets: p.diets, budgetPerPortionRub: p.budget_per_portion_kopecks === null ? null : p.budget_per_portion_kopecks / 100,
    maxCookMinutes: p.max_cook_minutes, equipment: p.equipment, preferredStores: p.preferred_stores,
  };
}

export async function updatePreferences(userId: number, i: PreferencesInput): Promise<void> {
  const cur = await getPreferences(userId);
  const n = { ...cur, ...Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)) } as Preferences;
  await db()`update user_preferences set city = ${n.city}, people_count = ${n.peopleCount}, favorite_categories = ${n.favoriteCategories},
    disliked_ingredients = ${n.dislikedIngredients}, allergens = ${n.allergens}, diets = ${n.diets},
    budget_per_portion_kopecks = ${n.budgetPerPortionRub === null ? null : n.budgetPerPortionRub * 100}, max_cook_minutes = ${n.maxCookMinutes},
    equipment = ${n.equipment}, preferred_stores = ${n.preferredStores}, updated_at = now() where user_id = ${userId}`;
}

export async function getSettings(userId: number): Promise<Settings> {
  const [s] = await db()<{ theme: Settings["theme"]; timezone: string; haptics: boolean; sound: boolean; modes: string[]; notify_daily_idea: boolean; notify_daily_time: string | null; notify_shopping: boolean; notify_family: boolean; bot_can_write: boolean }[]>`
    select * from user_settings where user_id = ${userId}`;
  if (!s) throw new Error("settings missing");
  return {
    theme: s.theme, timezone: s.timezone, haptics: s.haptics, sound: s.sound, modes: s.modes, notifyDailyIdea: s.notify_daily_idea,
    notifyDailyTime: s.notify_daily_time?.slice(0, 5) ?? null, notifyShopping: s.notify_shopping, notifyFamily: s.notify_family, botCanWrite: s.bot_can_write,
  };
}

export async function updateSettings(userId: number, i: z.infer<typeof settingsSchema>): Promise<void> {
  const n = { ...(await getSettings(userId)), ...Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)) } as Settings;
  await db()`update user_settings set theme = ${n.theme}, timezone = ${n.timezone}, haptics = ${n.haptics}, sound = ${n.sound}, modes = ${n.modes},
    notify_daily_idea = ${n.notifyDailyIdea}, notify_daily_time = ${n.notifyDailyTime}, notify_shopping = ${n.notifyShopping},
    notify_family = ${n.notifyFamily}, bot_can_write = ${n.botCanWrite}, updated_at = now() where user_id = ${userId}`;
}

export async function markOnboarded(userId: number): Promise<void> {
  await db()`update users set onboarded_at = coalesce(onboarded_at, now()) where id = ${userId}`;
}

/** Владелец общих данных: семья, если пользователь в ней состоит, иначе сам пользователь. */
export interface Scope { userId: number; householdId: number | null }
export async function scopeOf(userId: number): Promise<Scope> {
  const [m] = await db()<{ household_id: number }[]>`select household_id from household_members where user_id = ${userId}`;
  return { userId, householdId: m?.household_id ?? null };
}

export async function proUntil(userId: number): Promise<Date | null> {
  const [r] = await db()<{ ends_at: Date | null }[]>`select max(ends_at) as ends_at from subscriptions where user_id = ${userId} and canceled_at is null`;
  return r?.ends_at && r.ends_at > new Date() ? r.ends_at : null;
}

export async function flags(): Promise<Record<string, boolean>> {
  const rows = await db()<{ key: string; enabled: boolean }[]>`select key, enabled from feature_flags`;
  return Object.fromEntries(rows.map((r) => [r.key, r.enabled]));
}

/** Полное удаление аккаунта по запросу пользователя (каскад по FK). Платежи сохраняются обезличенными из-за учёта. */
export async function deleteAccount(userId: number): Promise<void> {
  await db().begin(async (tx) => {
    await tx`delete from household_members where user_id = ${userId}`;
    await tx`update users set first_name = '', last_name = null, username = null, photo_url = null, deleted_at = now(), telegram_id = -id where id = ${userId}`;
    for (const t of ["user_preferences", "favorites", "recipe_history", "recipe_feedback", "cooking_sessions", "pantry_suggestions", "notifications"] as const) {
      await tx.unsafe(`delete from ${t} where user_id = $1`, [userId]);
    }
    await tx`delete from pantry_items where owner_user_id = ${userId}`;
    await tx`delete from shopping_lists where owner_user_id = ${userId}`;
    await tx`delete from meal_plans where owner_user_id = ${userId}`;
  });
}
