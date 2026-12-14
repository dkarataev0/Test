import { createHmac } from "node:crypto";
import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(""),
  TELEGRAM_BOT_USERNAME: z.string().optional().default(""),
  APP_URL: z.string().optional().default("http://localhost:3000"),
  CRON_SECRET: z.string().optional().default(""),
  ADMIN_TELEGRAM_IDS: z.string().optional().default(""),
  // hourly — cron раз в час, уведомление в выбранный пользователем час; daily — cron раз в сутки (Vercel Hobby), время не выбирается
  NOTIFY_SCHEDULE: z.enum(["hourly", "daily"]).optional().default("hourly"),
  DEMO_MODE: z.enum(["true", "false"]).optional().default("false"),
  INIT_DATA_MAX_AGE_SECONDS: z.coerce.number().int().positive().optional().default(86400),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_MODEL: z.string().optional().default("gpt-4o-mini"),
  AI_MONTHLY_BUDGET_USD: z.coerce.number().nonnegative().optional().default(20),
  SUPABASE_URL: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  STORAGE_BUCKET: z.string().optional().default("recipe-images"),
  VKUSVILL_MCP_URL: z.string().optional().default(""),
  VKUSVILL_MCP_TOKEN: z.string().optional().default(""),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) throw new Error(`Неверная конфигурация окружения: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  if (parsed.data.DEMO_MODE === "true" && process.env.VERCEL_ENV === "production") {
    throw new Error("DEMO_MODE нельзя включать в production");
  }
  // На Vercel адрес продакшена известен из системной переменной — APP_URL можно не задавать
  if (!process.env.APP_URL && process.env.VERCEL_PROJECT_PRODUCTION_URL) parsed.data.APP_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  cached = parsed.data;
  return cached;
}

export const isDemo = (): boolean => env().DEMO_MODE === "true";

/** Секрет вебхука: TELEGRAM_WEBHOOK_SECRET или, если не задан, HMAC от токена бота — чтобы не настраивать отдельно. */
export function webhookSecret(): string {
  const e = env();
  if (e.TELEGRAM_WEBHOOK_SECRET) return e.TELEGRAM_WEBHOOK_SECRET;
  if (!e.TELEGRAM_BOT_TOKEN) return "";
  return createHmac("sha256", e.TELEGRAM_BOT_TOKEN).update("foodroll-webhook").digest("hex");
}
export const adminTelegramIds = (): Set<number> =>
  new Set(env().ADMIN_TELEGRAM_IDS.split(",").map((s) => Number(s.trim())).filter((n) => Number.isSafeInteger(n) && n > 0));
