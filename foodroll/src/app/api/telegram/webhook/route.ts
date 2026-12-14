import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { handleUpdate } from "@/server/telegram/bot";

/** Webhook Bot API. Подлинность — по заголовку X-Telegram-Bot-Api-Secret-Token (setWebhook secret_token). */
export async function POST(req: Request): Promise<Response> {
  const secret = env().TELEGRAM_WEBHOOK_SECRET;
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    await handleUpdate(await req.json());
  } catch (e) {
    // 200, чтобы Telegram не ретраил бесконечно; ошибка — в логах. Платёжные операции идемпотентны.
    console.error("[webhook]", e);
  }
  return NextResponse.json({ ok: true });
}
