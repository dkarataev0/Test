import "server-only";
import { env, webhookSecret } from "../env";
import { tg } from "./api";
import { BOT_COMMANDS } from "@/domain/bot-commands";

let cachedUsername: string | null = null;

/** Имя бота: из TELEGRAM_BOT_USERNAME или из getMe (кэшируется на процесс). */
export async function botUsername(): Promise<string> {
  if (env().TELEGRAM_BOT_USERNAME) return env().TELEGRAM_BOT_USERNAME;
  if (cachedUsername !== null) return cachedUsername;
  if (!env().TELEGRAM_BOT_TOKEN) return "";
  try {
    cachedUsername = (await tg<{ username: string }>("getMe")).username;
  } catch {
    return "";
  }
  return cachedUsername;
}

/** Регистрирует вебхук, команды и кнопку меню. Токен не покидает сервер. */
export async function registerBot(): Promise<{ username: string; webhook: string }> {
  const appUrl = env().APP_URL.replace(/\/$/, "");
  if (!appUrl.startsWith("https://")) throw new Error("APP_URL должен быть https");
  const me = await tg<{ username: string }>("getMe");
  const webhook = `${appUrl}/api/telegram/webhook`;
  await tg("setWebhook", { url: webhook, secret_token: webhookSecret(), allowed_updates: ["message", "pre_checkout_query", "my_chat_member"] });
  await tg("setMyCommands", { commands: BOT_COMMANDS, language_code: "ru" });
  await tg("setMyCommands", { commands: BOT_COMMANDS });
  await tg("setChatMenuButton", { menu_button: { type: "web_app", text: "FoodRoll", web_app: { url: appUrl } } });
  cachedUsername = me.username;
  return { username: me.username, webhook };
}
