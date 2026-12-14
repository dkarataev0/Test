import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth/session";
import { addItems, getList, patchItem } from "@/server/repo/shopping";
import { generatePlan, rebuildShopping } from "@/server/repo/plans";
import { pantryUpsertSchema, upsertPantry } from "@/server/repo/pantry";
import { recipeDetail } from "@/server/recipes";
import { applySuccessfulPayment } from "@/server/telegram/payments";
import { initDataFor, newUser, reqWith } from "./helpers";

afterAll(async () => { await db().end(); });

async function recipeId(slug: string) {
  const [r] = await db()<{ id: number }[]>`select id from recipes where slug = ${slug}`;
  return r!.id;
}

describe("аутентификация", () => {
  it("принимает подписанный initData и создаёт пользователя", async () => {
    const u = await requireUser(reqWith(`tma ${initDataFor({ id: 777001, first_name: "Анна" })}`));
    expect(u.telegramId).toBe(777001);
    expect(u.onboarded).toBe(false);
  });
  it("отклоняет подделанный initData", async () => {
    const raw = initDataFor({ id: 777002, first_name: "Ева" }).replace("777002", "1");
    await expect(requireUser(reqWith(`tma ${raw}`))).rejects.toMatchObject({ status: 401 });
  });
  it("отклоняет просроченный initData", async () => {
    const raw = initDataFor({ id: 777003, first_name: "Олег" }, Math.floor(Date.now() / 1000) - 2 * 86400);
    await expect(requireUser(reqWith(`tma ${raw}`))).rejects.toMatchObject({ status: 401 });
  });
  it("демо-вход выключен вне DEMO_MODE", async () => {
    await expect(requireUser(reqWith("demo"))).rejects.toMatchObject({ status: 401 });
  });
});

describe("стоимость и холодильник", () => {
  it("демо-цены помечены, а продукт из холодильника уходит в «есть»", async () => {
    const u = await newUser();
    const before = await recipeDetail("borshch", u.id, 4);
    expect(before.cost.hasDemoPrices).toBe(true);
    const [beet] = await db()<{ id: number }[]>`select id from ingredients where name = 'Свёкла'`;
    await upsertPantry(u.id, pantryUpsertSchema.parse({ items: [{ ingredientId: beet!.id, quantity: 1000 }] }));
    const after = await recipeDetail("borshch", u.id, 4);
    expect(after.cost.counts.have).toBe(before.cost.counts.have + 1); // соль и т.п. считаются «есть»
    expect(after.cost.purchaseCost).toBeLessThan(before.cost.purchaseCost);
    expect(Number.isInteger(after.cost.usedCost)).toBe(true);
  });
});

describe("список покупок", () => {
  it("объединяет одинаковые продукты и ловит конфликт версий", async () => {
    const u = await newUser();
    const rid = await recipeId("borshch");
    await addItems(u.id, { kind: "recipe", recipeId: rid, servings: 4, includeOptional: false });
    const once = await getList(u.id);
    await addItems(u.id, { kind: "recipe", recipeId: rid, servings: 4, includeOptional: false });
    const twice = await getList(u.id);
    expect(twice.items.length).toBe(once.items.length);
    const beef1 = once.items.find((i) => i.name.startsWith("Говядина"))!;
    const beef2 = twice.items.find((i) => i.id === beef1.id)!;
    expect(beef2.amount).toBeCloseTo(beef1.amount! * 2, 5);

    const item = twice.items[0]!;
    await patchItem(u.id, item.id, { version: item.version, isChecked: true });
    await expect(patchItem(u.id, item.id, { version: item.version, isChecked: false })).rejects.toMatchObject({ status: 409 });
  });

  it("чужую позицию изменить нельзя", async () => {
    const a = await newUser();
    const b = await newUser();
    await addItems(a.id, { kind: "custom", name: "Хлеб", amount: 1, unit: "pcs" });
    const item = (await getList(a.id)).items[0]!;
    await expect(patchItem(b.id, item.id, { version: item.version, isChecked: true })).rejects.toMatchObject({ status: 404 });
  });
});

describe("меню", () => {
  it("пересборка списка не трогает ручные и отмеченные позиции", async () => {
    const u = await newUser();
    const plan = await generatePlan(u.id, { days: 3, meals: ["breakfast", "dinner"], people: 2, leftovers: false, startsOn: "2026-12-14" }, 42);
    expect(plan.items.length).toBe(6);
    await addItems(u.id, { kind: "custom", name: "Салфетки", amount: null, unit: null });
    let list = await getList(u.id);
    const fromPlan = list.items.find((i) => i.ingredientId !== null)!;
    await patchItem(u.id, fromPlan.id, { version: fromPlan.version, isChecked: true });
    await rebuildShopping(u.id, plan.id);
    list = await getList(u.id);
    expect(list.items.some((i) => i.name === "Салфетки")).toBe(true);
    expect(list.items.some((i) => i.id === fromPlan.id && i.isChecked)).toBe(true);
  });
});

describe("оплата Stars", () => {
  it("successful_payment идемпотентен и выдаёт PRO", async () => {
    const u = await newUser();
    await db()`insert into payments (user_id, tariff_code, payload, stars) values (${u.id}, 'pro_quarter', 'test-payload-1', 499)`;
    const sp = { currency: "XTR", total_amount: 499, invoice_payload: "test-payload-1", telegram_payment_charge_id: "charge-1" };
    expect(await applySuccessfulPayment(u.telegramId, sp)).toBe("applied");
    expect(await applySuccessfulPayment(u.telegramId, sp)).toBe("duplicate");
    const subs = await db()<{ n: number }[]>`select count(*)::int as n from subscriptions where user_id = ${u.id}`;
    expect(subs[0]!.n).toBe(1);
  });
  it("платёж от другого пользователя не применяется", async () => {
    const u = await newUser();
    await db()`insert into payments (user_id, tariff_code, payload, stars) values (${u.id}, 'pro_month', 'test-payload-2', 199)`;
    expect(await applySuccessfulPayment(123, { currency: "XTR", total_amount: 199, invoice_payload: "test-payload-2", telegram_payment_charge_id: "charge-2" })).toBe("unknown");
  });
});
