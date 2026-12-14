import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import { ApiError } from "../http";
import { tg } from "./api";

/**
 * Telegram Stars (валюта XTR, provider_token пустой, ровно одна позиция цены).
 * Подписка Stars возможна только с периодом 2592000 с (30 дней) — так оформлен месячный тариф.
 * 3 и 12 месяцев — разовая покупка срока доступа.
 * Документация: https://core.telegram.org/bots/payments-stars, https://core.telegram.org/bots/api#createinvoicelink
 */
export const STARS_SUBSCRIPTION_PERIOD = 2592000;

export interface Tariff { code: string; title: string; stars: number; periodDays: number; isSubscription: boolean }

export async function activeTariffs(): Promise<Tariff[]> {
  return db()<Tariff[]>`select code, title, stars, period_days as "periodDays", is_subscription as "isSubscription" from tariffs where is_active order by sort_order`;
}

export async function createInvoice(userId: number, tariffCode: string): Promise<{ url: string; payload: string }> {
  const [t] = await db()<Tariff[]>`select code, title, stars, period_days as "periodDays", is_subscription as "isSubscription" from tariffs where code = ${tariffCode} and is_active`;
  if (!t) throw new ApiError(404, "Тариф не найден");
  const payload = `fr_${userId}_${t.code}_${randomBytes(8).toString("hex")}`;
  await db()`insert into payments (user_id, tariff_code, payload, stars, is_recurring) values (${userId}, ${t.code}, ${payload}, ${t.stars}, ${t.isSubscription})`;
  const url = await tg<string>("createInvoiceLink", {
    title: `FoodRoll PRO — ${t.title.replace(/^PRO\s*/i, "")}`.slice(0, 32),
    description: "Безлимитное меню, расширенный холодильник, семейный режим без ограничений и помощник с распознаванием продуктов.",
    payload, currency: "XTR", prices: [{ label: t.title, amount: t.stars }],
    ...(t.isSubscription ? { subscription_period: STARS_SUBSCRIPTION_PERIOD } : {}),
  });
  return { url, payload };
}

/** pre_checkout_query: проверяем, что счёт наш, не оплачен и сумма совпадает. */
export async function validatePreCheckout(q: { id: string; from: { id: number }; currency: string; total_amount: number; invoice_payload: string }): Promise<{ ok: boolean; error?: string }> {
  const [p] = await db()<{ id: number; stars: number; status: string; telegram_id: number }[]>`
    select p.id, p.stars, p.status, u.telegram_id from payments p join users u on u.id = p.user_id where p.payload = ${q.invoice_payload}`;
  if (!p || p.telegram_id !== q.from.id) return { ok: false, error: "Счёт не найден. Откройте оплату заново из приложения." };
  if (q.currency !== "XTR" || q.total_amount !== p.stars) return { ok: false, error: "Сумма счёта изменилась. Откройте оплату заново." };
  if (p.status === "paid") return { ok: false, error: "Этот счёт уже оплачен." };
  await db()`update payments set status = 'pre_checkout_ok' where id = ${p.id} and status = 'created'`;
  return { ok: true };
}

/**
 * successful_payment. Идемпотентно по telegram_payment_charge_id: повторная доставка апдейта ничего не меняет.
 * Для продления подписки Telegram присылает новый successful_payment с is_recurring и тем же payload.
 */
export async function applySuccessfulPayment(fromId: number, sp: { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string; subscription_expiration_date?: number; is_recurring?: boolean; is_first_recurring?: boolean }): Promise<"applied" | "duplicate" | "unknown"> {
  return db().begin(async (tx) => {
    const [dup] = await tx`select 1 from payments where telegram_payment_charge_id = ${sp.telegram_payment_charge_id}`;
    if (dup) return "duplicate" as const;
    const [orig] = await tx<{ id: number; user_id: number; tariff_code: string; status: string; telegram_id: number; period_days: number }[]>`
      select p.id, p.user_id, p.tariff_code, p.status, u.telegram_id, t.period_days from payments p join users u on u.id = p.user_id join tariffs t on t.code = p.tariff_code
      where p.payload = ${sp.invoice_payload} order by p.id limit 1 for update of p`;
    if (!orig || orig.telegram_id !== fromId) return "unknown" as const;
    let paymentId = orig.id;
    if (orig.status === "paid") {
      // продление подписки: новая запись платежа с тем же payload
      const [n] = await tx<{ id: number }[]>`insert into payments (user_id, tariff_code, payload, stars, status, telegram_payment_charge_id, is_recurring, paid_at, subscription_expires_at)
        values (${orig.user_id}, ${orig.tariff_code}, ${sp.invoice_payload + ":" + sp.telegram_payment_charge_id}, ${sp.total_amount}, 'paid', ${sp.telegram_payment_charge_id}, true, now(),
        ${sp.subscription_expiration_date ? new Date(sp.subscription_expiration_date * 1000) : null}) returning id`;
      paymentId = n!.id;
    } else {
      await tx`update payments set status = 'paid', telegram_payment_charge_id = ${sp.telegram_payment_charge_id}, paid_at = now(),
        subscription_expires_at = ${sp.subscription_expiration_date ? new Date(sp.subscription_expiration_date * 1000) : null} where id = ${orig.id}`;
    }
    const [cur] = await tx<{ ends_at: Date | null }[]>`select max(ends_at) as ends_at from subscriptions where user_id = ${orig.user_id} and canceled_at is null`;
    const start = cur?.ends_at && cur.ends_at > new Date() ? cur.ends_at : new Date();
    const end = sp.subscription_expiration_date ? new Date(Math.max(sp.subscription_expiration_date * 1000, start.getTime())) : new Date(start.getTime() + orig.period_days * 86400_000);
    await tx`insert into subscriptions (user_id, starts_at, ends_at, payment_id, is_auto_renew) values (${orig.user_id}, ${start}, ${end}, ${paymentId}, ${Boolean(sp.is_recurring)})`;
    return "applied" as const;
  });
}

/** Возврат Stars (из админки) — refundStarPayment, затем отзыв доступа. */
export async function refund(paymentId: number, actorId: number): Promise<void> {
  const [p] = await db()<{ id: number; status: string; charge: string | null; telegram_id: number }[]>`
    select p.id, p.status, p.telegram_payment_charge_id as charge, u.telegram_id from payments p join users u on u.id = p.user_id where p.id = ${paymentId}`;
  if (!p || p.status !== "paid" || !p.charge) throw new ApiError(422, "Возврат возможен только для оплаченного платежа");
  await tg("refundStarPayment", { user_id: p.telegram_id, telegram_payment_charge_id: p.charge });
  await db().begin(async (tx) => {
    await tx`update payments set status = 'refunded', refunded_at = now() where id = ${p.id}`;
    await tx`update subscriptions set canceled_at = now() where payment_id = ${p.id}`;
    await tx`insert into audit_logs (actor_id, action, entity, entity_id) values (${actorId}, 'refund', 'payment', ${String(p.id)})`;
  });
}

/** Отмена/возобновление автопродления подписки пользователем (editUserStarSubscription). */
export async function setAutoRenew(userId: number, enabled: boolean): Promise<void> {
  const [p] = await db()<{ charge: string; telegram_id: number; sub_id: number }[]>`
    select p.telegram_payment_charge_id as charge, u.telegram_id, s.id as sub_id from subscriptions s join payments p on p.id = s.payment_id join users u on u.id = s.user_id
    where s.user_id = ${userId} and p.is_recurring and s.ends_at > now() and s.canceled_at is null order by s.ends_at desc limit 1`;
  if (!p) throw new ApiError(404, "Активной подписки с автопродлением нет");
  await tg("editUserStarSubscription", { user_id: p.telegram_id, telegram_payment_charge_id: p.charge, is_canceled: !enabled });
  await db()`update subscriptions set is_auto_renew = ${enabled} where id = ${p.sub_id}`;
}

export async function paymentHistory(userId: number) {
  return db()<{ id: number; tariffCode: string; stars: number; status: string; paidAt: Date | null; createdAt: Date }[]>`
    select id, tariff_code as "tariffCode", stars, status, paid_at as "paidAt", created_at as "createdAt" from payments where user_id = ${userId} and status in ('paid','refunded') order by created_at desc limit 50`;
}
