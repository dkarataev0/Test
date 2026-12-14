import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { runDailyNotifications } from "@/server/notifications";

/** Vercel Cron вызывает с Authorization: Bearer CRON_SECRET. Шлём только тем, кто сам включил уведомления. */
export async function GET(req: Request): Promise<Response> {
  const expected = `Bearer ${env().CRON_SECRET}`;
  const got = req.headers.get("authorization") ?? "";
  if (!env().CRON_SECRET || got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json(await runDailyNotifications(new Date(), env().NOTIFY_SCHEDULE === "daily"));
}
