import "server-only";
import { db } from "./db";
import { tg, webAppButton } from "./telegram/api";
import { TelegramApiError } from "./telegram/api";
import { catalog, toCandidate } from "./catalog";
import { recommend } from "@/domain/recommend";
import { userContext } from "./repo/context";

/**
 * Ежедневная идея блюда — только пользователям, которые включили её сами и разрешили боту писать.
 * Время сравнивается в часовом поясе пользователя; не чаще одного раза в сутки.
 */
export async function runDailyNotifications(now = new Date(), anyHour = false): Promise<{ sent: number; failed: number; skipped: number }> {
  const sql = db();
  const users = await sql<{ id: number; telegram_id: number }[]>`
    select u.id, u.telegram_id from users u join user_settings s on s.user_id = u.id
    where s.notify_daily_idea and s.bot_can_write and u.deleted_at is null and not u.is_blocked
      and (${anyHour} or s.notify_daily_time is null or extract(hour from (${now}::timestamptz at time zone s.timezone)) = extract(hour from s.notify_daily_time))
      and not exists (select 1 from notifications n where n.user_id = u.id and n.kind = 'daily_idea' and n.send_after > ${now}::timestamptz - interval '20 hours')
    limit 500`;
  const c = await catalog();
  let sent = 0, failed = 0, skipped = 0;
  for (const u of users) {
    const pick = recommend(c.recipes.map(toCandidate), await userContext(u.id));
    const r = pick ? c.byId.get(pick.id) : undefined;
    if (!r) { skipped++; continue; }
    const [n] = await sql<{ id: number }[]>`insert into notifications (user_id, kind, payload, send_after) values (${u.id}, 'daily_idea', ${sql.json({ recipeId: r.id })}, ${now}) returning id`;
    try {
      await tg("sendMessage", { chat_id: u.telegram_id, text: `Идея на сегодня: ${r.title} (${r.totalMinutes} мин)`, reply_markup: { inline_keyboard: [[webAppButton("Открыть рецепт", `/recipes/${r.slug}`)]] } });
      await sql`update notifications set status = 'sent', sent_at = now() where id = ${n!.id}`;
      sent++;
    } catch (e) {
      failed++;
      await sql`update notifications set status = 'failed', error = ${e instanceof Error ? e.message.slice(0, 300) : "error"} where id = ${n!.id}`;
      if (e instanceof TelegramApiError && e.code === 403) await sql`update user_settings set bot_can_write = false where user_id = ${u.id}`;
    }
  }
  return { sent, failed, skipped };
}
