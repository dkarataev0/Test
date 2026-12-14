import { timingSafeEqual } from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { env, isDemo } from "@/server/env";
import { migrate } from "../../../../scripts/migrate";
import { seed } from "../../../../scripts/seed";
import { registerBot } from "@/server/telegram/register";

export const maxDuration = 60;

/**
 * Первичная настройка базы с сервера (когда до базы нельзя достучаться напрямую).
 * POST с Authorization: Bearer <SETUP_SECRET>. Без SETUP_SECRET эндпоинт выключен.
 * Миграции и сид идемпотентны; демо-цены грузятся только в демо-режиме.
 * Если задан TELEGRAM_BOT_TOKEN — заодно регистрирует вебхук, команды и кнопку меню бота.
 */
export async function POST(req: Request): Promise<Response> {
  const secret = process.env.SETUP_SECRET ?? "";
  const expected = `Bearer ${secret}`;
  const got = req.headers.get("authorization") ?? "";
  if (!secret || got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const log: string[] = [];
  try {
    await migrate(env().DATABASE_URL, (m) => log.push(m), path.join(process.cwd(), "db/migrations"));
    await seed(env().DATABASE_URL, { demoPrices: isDemo() }, (m) => log.push(m));
    // Бот регистрируется только на продакшене: у превью свой адрес, вебхук на него вешать нельзя
    if (env().TELEGRAM_BOT_TOKEN && process.env.VERCEL_ENV !== "preview") {
      const bot = await registerBot();
      log.push(`бот @${bot.username}: вебхук ${bot.webhook}`);
    }
    return NextResponse.json({ ok: true, log });
  } catch (e) {
    return NextResponse.json({ ok: false, log, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
