import "server-only";
import { db } from "../db";
import { tg, webAppButton } from "./api";
import { applySuccessfulPayment, validatePreCheckout } from "./payments";
import { catalog, toCandidate } from "../catalog";
import { recommend } from "@/domain/recommend";
import { userContext } from "../repo/context";
import { formatRub } from "@/domain/money";
import { BOT_COMMANDS } from "@/domain/bot-commands";

interface Update {
  update_id: number;
  message?: { message_id: number; chat: { id: number; type: string }; from?: { id: number; first_name: string; username?: string; language_code?: string }; text?: string; successful_payment?: Parameters<typeof applySuccessfulPayment>[1]; refunded_payment?: { telegram_payment_charge_id: string } };
  pre_checkout_query?: Parameters<typeof validatePreCheckout>[0];
  my_chat_member?: { chat: { id: number }; new_chat_member: { status: string } };
}

const CATEGORY_CMD: Record<string, string> = { "/breakfast": "breakfast", "/lunch": "lunch", "/dinner": "dinner" };

export { BOT_COMMANDS };

async function userIdByTelegram(tgId: number): Promise<number | null> {
  const [u] = await db()<{ id: number }[]>`select id from users where telegram_id = ${tgId}`;
  return u?.id ?? null;
}

async function ideaText(tgId: number, category?: string): Promise<{ text: string; slug: string | null }> {
  const c = await catalog();
  const uid = await userIdByTelegram(tgId);
  const pool = c.recipes.filter((r) => !category || r.category === category || (category === "lunch" && r.category === "soups"));
  const pick = uid
    ? recommend(pool.map(toCandidate), await userContext(uid))
    : { id: pool[Math.floor(Math.random() * pool.length)]?.id ?? -1 };
  const r = pick ? c.byId.get(pick.id) : undefined;
  if (!r) return { text: "Не нашлось подходящего блюда. Проверьте ограничения в профиле.", slug: null };
  const cost = r.costPerPortion !== null ? `\n💰 ~${formatRub(r.costPerPortion)} за порцию${r.hasDemoPrices ? " (демо-цены)" : ""}` : "";
  return { text: `🍽 <b>${escape(r.title)}</b>\n${escape(r.description)}\n⏱ ${r.totalMinutes} мин${cost}`, slug: r.slug };
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function handleUpdate(u: Update): Promise<void> {
  if (u.pre_checkout_query) {
    const res = await validatePreCheckout(u.pre_checkout_query);
    await tg("answerPreCheckoutQuery", { pre_checkout_query_id: u.pre_checkout_query.id, ok: res.ok, ...(res.error ? { error_message: res.error } : {}) });
    return;
  }
  if (u.my_chat_member && ["kicked", "left"].includes(u.my_chat_member.new_chat_member.status)) {
    // Пользователь заблокировал бота — перестаём слать уведомления.
    await db()`update user_settings set bot_can_write = false, notify_daily_idea = false, notify_shopping = false, notify_family = false
      where user_id = (select id from users where telegram_id = ${u.my_chat_member.chat.id})`;
    return;
  }
  const m = u.message;
  if (!m?.from) return;
  if (m.successful_payment) {
    const r = await applySuccessfulPayment(m.from.id, m.successful_payment);
    if (r === "applied") await tg("sendMessage", { chat_id: m.chat.id, text: "Спасибо! FoodRoll PRO активирован ⭐️", reply_markup: { inline_keyboard: [[webAppButton("Открыть FoodRoll")]] } });
    return;
  }
  if (m.refunded_payment) {
    await db()`update payments set status = 'refunded', refunded_at = now() where telegram_payment_charge_id = ${m.refunded_payment.telegram_payment_charge_id} and status <> 'refunded'`;
    await db()`update subscriptions set canceled_at = now() where payment_id in (select id from payments where telegram_payment_charge_id = ${m.refunded_payment.telegram_payment_charge_id})`;
    return;
  }
  if (m.chat.type !== "private" || !m.text) return;
  const cmd = m.text.split(/[\s@]/)[0]!.toLowerCase();
  const send = (text: string, extra: Record<string, unknown> = {}) => tg("sendMessage", { chat_id: m.chat.id, text, parse_mode: "HTML", ...extra });

  switch (cmd) {
    case "/start": {
      const param = m.text.split(" ")[1];
      const path = param?.startsWith("join_") ? `/?join=${encodeURIComponent(param.slice(5))}` : "";
      await send(`Привет, ${escape(m.from.first_name)}! 👋\nFoodRoll подскажет, что приготовить сегодня, соберёт меню и список покупок.`, { reply_markup: { inline_keyboard: [[webAppButton("🍳 Что приготовить?", path)]] } });
      return;
    }
    case "/random": case "/breakfast": case "/lunch": case "/dinner": {
      const idea = await ideaText(m.from.id, CATEGORY_CMD[cmd]);
      await send(idea.text, idea.slug ? { reply_markup: { inline_keyboard: [[webAppButton("Открыть рецепт", `/recipes/${idea.slug}`)]] } } : {});
      return;
    }
    case "/menu": await send("Меню на неделю с автоматическим списком покупок:", { reply_markup: { inline_keyboard: [[webAppButton("📅 Открыть меню", "/menu")]] } }); return;
    case "/shopping": await send("Ваш список покупок:", { reply_markup: { inline_keyboard: [[webAppButton("🛒 Открыть список", "/shopping")]] } }); return;
    case "/settings": await send("Уведомления, аллергии и предпочтения:", { reply_markup: { inline_keyboard: [[webAppButton("⚙️ Настройки", "/profile")]] } }); return;
    case "/paysupport": {
      const text = m.text.slice(cmd.length).trim();
      if (!text) {
        await send("Опишите проблему с оплатой одним сообщением после команды, например:\n<code>/paysupport 12.12 оплатил PRO, но доступ не открылся</code>");
        return;
      }
      const uid = await userIdByTelegram(m.from.id);
      await db()`insert into user_reports (user_id, kind, message) values (${uid}, 'other', ${"[оплата] " + text.slice(0, 2000)})`;
      await send("Обращение принято. Мы ответим в этом чате. Возврат Stars возможен по правилам Telegram.");
      return;
    }
    case "/help":
    default:
      await send("Команды:\n" + BOT_COMMANDS.map((c) => `/${c.command} — ${c.description}`).join("\n"));
  }
}
