import "server-only";
import { env } from "../env";

export class TelegramApiError extends Error { constructor(public method: string, public description: string, public code: number) { super(`${method}: ${description}`); } }

/** Вызов Bot API. Токен остаётся на сервере. */
export async function tg<T = unknown>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const token = env().TELEGRAM_BOT_TOKEN;
  if (!token) throw new TelegramApiError(method, "TELEGRAM_BOT_TOKEN не задан", 0);
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string; error_code?: number };
  if (!json.ok) throw new TelegramApiError(method, json.description ?? "unknown", json.error_code ?? res.status);
  return json.result as T;
}

export const webAppButton = (text: string, path = "") => ({ text, web_app: { url: `${env().APP_URL}${path}` } });
