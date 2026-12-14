import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Проверка Telegram Mini App initData по официальному алгоритму:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
 * hash = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
 * data_check_string — пары key=value (кроме hash), отсортированные по ключу, через \n.
 */
export const telegramUserSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string().max(256).default(""),
  last_name: z.string().max(256).optional(),
  username: z.string().max(64).optional(),
  language_code: z.string().max(16).optional(),
  is_premium: z.boolean().optional(),
  photo_url: z.string().url().optional(),
  allows_write_to_pm: z.boolean().optional(),
});
export type TelegramUser = z.infer<typeof telegramUserSchema>;

export type InitDataResult =
  | { ok: true; user: TelegramUser; authDate: number; startParam: string | null }
  | { ok: false; reason: "missing" | "bad_hash" | "expired" | "bad_user" | "no_token" };

export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()].filter(([k]) => k !== "hash").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("\n");
}

export function signInitData(params: URLSearchParams, botToken: string): string {
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  return createHmac("sha256", secret).update(dataCheckString(params)).digest("hex");
}

export function verifyInitData(raw: string, botToken: string, maxAgeSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): InitDataResult {
  if (!botToken) return { ok: false, reason: "no_token" };
  if (!raw) return { ok: false, reason: "missing" };
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, reason: "bad_hash" };
  const expected = Buffer.from(signInitData(params, botToken), "hex");
  const got = Buffer.from(hash, "hex");
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return { ok: false, reason: "bad_hash" };

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) return { ok: false, reason: "expired" };
  if (nowSeconds - authDate > maxAgeSeconds || authDate - nowSeconds > 60) return { ok: false, reason: "expired" };

  let parsed: unknown;
  try { parsed = JSON.parse(params.get("user") ?? ""); } catch { return { ok: false, reason: "bad_user" }; }
  const user = telegramUserSchema.safeParse(parsed);
  if (!user.success) return { ok: false, reason: "bad_user" };
  return { ok: true, user: user.data, authDate, startParam: params.get("start_param") };
}
