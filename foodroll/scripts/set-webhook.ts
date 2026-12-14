/**
 * Регистрирует вебхук, команды и кнопку меню бота.
 * Запуск: TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... APP_URL=https://... npm run bot:webhook
 */
import { BOT_COMMANDS } from "../src/domain/bot-commands";

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const appUrl = process.env.APP_URL?.replace(/\/$/, "");
if (!token || !secret || !appUrl?.startsWith("https://")) {
  console.error("Нужны TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET и APP_URL (https://)");
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  console.error("TELEGRAM_WEBHOOK_SECRET: допустимы только A-Z, a-z, 0-9, _ и -");
  process.exit(1);
}

async function call(method: string, payload: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const json = (await res.json()) as { ok: boolean; description?: string };
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  console.log(`✓ ${method}`);
}

await call("setWebhook", {
  url: `${appUrl}/api/telegram/webhook`,
  secret_token: secret,
  allowed_updates: ["message", "pre_checkout_query", "my_chat_member"],
  drop_pending_updates: false,
});
await call("setMyCommands", { commands: BOT_COMMANDS, language_code: "ru" });
await call("setMyCommands", { commands: BOT_COMMANDS });
await call("setChatMenuButton", { menu_button: { type: "web_app", text: "FoodRoll", web_app: { url: appUrl } } });
