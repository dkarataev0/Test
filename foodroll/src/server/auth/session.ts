import "server-only";
import { db } from "../db";
import { adminTelegramIds, env, isDemo } from "../env";
import { verifyInitData, type TelegramUser } from "./telegram";
import { ApiError } from "../http";

export interface AppUser {
  id: number;
  telegramId: number;
  firstName: string;
  username: string | null;
  isAdmin: boolean;
  adminRole: string | null;
  onboarded: boolean;
  isDemo: boolean;
}

export const DEMO_TELEGRAM_ID = 1; // зарезервированный id демо-пользователя; реальные id Telegram начинаются выше

async function upsertUser(tg: TelegramUser): Promise<AppUser> {
  const sql = db();
  const [row] = await sql<{ id: bigint; onboarded_at: Date | null; role: string | null }[]>`
    insert into users (telegram_id, first_name, last_name, username, language_code, photo_url, is_premium_tg, last_seen_at)
    values (${tg.id}, ${tg.first_name}, ${tg.last_name ?? null}, ${tg.username ?? null}, ${tg.language_code ?? null}, ${tg.photo_url ?? null}, ${tg.is_premium ?? false}, now())
    on conflict (telegram_id) do update set
      first_name = excluded.first_name, last_name = excluded.last_name, username = excluded.username,
      language_code = excluded.language_code, photo_url = excluded.photo_url, is_premium_tg = excluded.is_premium_tg,
      last_seen_at = now(), deleted_at = null
    returning id, onboarded_at, (select role from admin_roles where user_id = users.id) as role`;
  if (!row) throw new Error("upsert user failed");
  let role = row.role;
  if (!role && adminTelegramIds().has(tg.id)) {
    await sql`insert into admin_roles (user_id, role) values (${row.id}, 'owner') on conflict do nothing`;
    role = "owner";
  }
  await sql`insert into user_preferences (user_id) values (${row.id}) on conflict do nothing`;
  await sql`insert into user_settings (user_id) values (${row.id}) on conflict do nothing`;
  return {
    id: Number(row.id), telegramId: tg.id, firstName: tg.first_name, username: tg.username ?? null,
    isAdmin: role !== null, adminRole: role, onboarded: row.onboarded_at !== null, isDemo: tg.id === DEMO_TELEGRAM_ID,
  };
}

/** Единственная точка аутентификации API. user id клиента никогда не принимается. */
export async function requireUser(req: Request): Promise<AppUser> {
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("tma ")) {
    const res = verifyInitData(header.slice(4), env().TELEGRAM_BOT_TOKEN, env().INIT_DATA_MAX_AGE_SECONDS);
    if (!res.ok) throw new ApiError(401, `initData: ${res.reason}`);
    return upsertUser(res.user);
  }
  if (isDemo() && header === "demo") {
    return upsertUser({ id: DEMO_TELEGRAM_ID, first_name: "Демо" });
  }
  throw new ApiError(401, "Требуется вход через Telegram");
}

export async function requireAdmin(req: Request, roles: string[] = ["owner", "admin", "editor", "support"]): Promise<AppUser> {
  const u = await requireUser(req);
  // В демо-режиме админку можно только смотреть: демо-ссылка публичная, изменения запрещены.
  if (u.isDemo && isDemo()) {
    if (req.method !== "GET") throw new ApiError(403, "В демо-режиме админка доступна только для просмотра");
    return { ...u, isAdmin: true, adminRole: "editor" };
  }
  if (!u.adminRole || !roles.includes(u.adminRole)) throw new ApiError(403, "Недостаточно прав");
  return u;
}
