import "server-only";
import { z } from "zod";
import { db } from "../db";
import { ApiError } from "../http";
import { getList } from "../repo/shopping";
import { getPreferences } from "../repo/users";
import { listStores } from "./registry";
import { VkusvillAdapter } from "./vkusvill";
import type { StoreProduct } from "./types";
import { packagesNeeded, sumKopecks } from "@/domain/money";

export type SelectionMode = "cheapest" | "best_match" | "popular";

export interface CartProposalLine {
  itemId: number;
  name: string;
  need: { amount: number | null; unit: string | null };
  status: "matched" | "needs_choice" | "not_found";
  options: (StoreProduct & { packages: number; lineTotal: number | null })[];
  chosen: string | null;          // externalId
  allergenNote: string | null;
}

export interface CartProposal { store: string; lines: CartProposalLine[]; total: number; isComplete: boolean; priced: number; note: string }

const scoreTitle = (title: string, query: string) => {
  const t = title.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  return words.filter((w) => t.includes(w.slice(0, Math.max(3, w.length - 2)))).length / Math.max(1, words.length);
};

/**
 * Шаги 1–8 автокорзины: берём неотмеченные позиции списка, ищем товары, считаем упаковки,
 * выбираем по режиму. Аллергенные продукты не подменяются: если совпадение неточное — «нужно выбрать».
 */
export async function proposeCart(userId: number, storeCode: string, mode: SelectionMode): Promise<CartProposal> {
  const store = (await listStores()).find((s) => s.code === storeCode);
  if (!store) throw new ApiError(404, "Магазин не найден");
  if (store.mode !== "cart_link" || storeCode !== "vkusvill") throw new ApiError(422, "Для этого магазина доступен только список покупок и переход на сайт");
  const adapter = new VkusvillAdapter();
  const list = await getList(userId);
  const prefs = await getPreferences(userId);
  const items = list.items.filter((i) => !i.isChecked).slice(0, 40);
  const lines: CartProposalLine[] = [];
  for (const it of items) {
    let products: StoreProduct[] = [];
    try { products = await adapter.searchProducts(it.name, 6); } catch { products = []; }
    const options = products.map((p) => {
      const sameUnit = it.amount !== null && it.unit !== null && p.packageUnit === it.unit && p.packageAmount;
      const packages = sameUnit ? packagesNeeded(it.amount!, p.packageAmount!) : 1;
      return { ...p, packages, lineTotal: p.priceKopecks === null ? null : p.priceKopecks * packages };
    });
    let chosen: (typeof options)[number] | undefined;
    const relevant = options.filter((o) => scoreTitle(o.title, it.name) >= 0.5);
    if (mode === "cheapest") chosen = [...relevant].filter((o) => o.lineTotal !== null).sort((a, b) => a.lineTotal! - b.lineTotal!)[0];
    else if (mode === "popular") chosen = relevant[0];
    else chosen = [...relevant].sort((a, b) => scoreTitle(b.title, it.name) - scoreTitle(a.title, it.name))[0];
    const allergenNote = prefs.allergens.length ? "Проверьте состав товара на сайте магазина: FoodRoll не гарантирует отсутствие аллергенов." : null;
    lines.push({
      itemId: it.id, name: it.name, need: { amount: it.amount, unit: it.unit },
      status: options.length === 0 ? "not_found" : chosen ? "matched" : "needs_choice",
      options, chosen: chosen?.externalId ?? null, allergenNote,
    });
  }
  const pricedLines = lines.filter((l) => l.chosen && l.options.find((o) => o.externalId === l.chosen)?.lineTotal !== null);
  const total = sumKopecks(pricedLines.map((l) => l.options.find((o) => o.externalId === l.chosen)!.lineTotal!));
  return {
    store: storeCode, lines, total, priced: pricedLines.length,
    isComplete: lines.every((l) => l.status === "matched") && pricedLines.length === lines.length,
    note: "Цены и наличие по вашему адресу подтверждаются на сайте ВкусВилла. Доставка не включена.",
  };
}

export const createCartSchema = z.object({
  store: z.literal("vkusvill"),
  lines: z.array(z.object({ itemId: z.number().int().positive(), externalId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(50), expectedPriceKopecks: z.number().int().positive().nullable() })).min(1).max(60),
});

/**
 * Шаги 9–13: перепроверка цен, создание ссылки на корзину. Заказ НЕ оформляется:
 * пользователь открывает ссылку и сам оформляет и оплачивает заказ на сайте магазина.
 */
export async function createCart(userId: number, input: z.infer<typeof createCartSchema>): Promise<{ cartId: number; links: string[]; priceChanges: { itemId: number; before: number; after: number | null }[] }> {
  const adapter = new VkusvillAdapter();
  if (!(await listStores()).find((s) => s.code === "vkusvill" && s.mode === "cart_link")) throw new ApiError(422, "Корзина ВкусВилла недоступна");
  const list = await getList(userId);
  const names = new Map(list.items.map((i) => [i.id, i.name]));
  const priceChanges: { itemId: number; before: number; after: number | null }[] = [];
  for (const l of input.lines) {
    if (!names.has(l.itemId)) throw new ApiError(400, "Позиция не из вашего списка");
    if (l.expectedPriceKopecks === null) continue;
    const fresh = (await adapter.searchProducts(names.get(l.itemId)!, 10).catch(() => [])).find((p) => p.externalId === l.externalId);
    if (!fresh || fresh.priceKopecks !== l.expectedPriceKopecks) priceChanges.push({ itemId: l.itemId, before: l.expectedPriceKopecks, after: fresh?.priceKopecks ?? null });
  }
  const links = await adapter.createCartLinks(input.lines.map((l) => ({ externalId: l.externalId, quantity: l.quantity, query: names.get(l.itemId)! })));
  const sql = db();
  const cartId = await sql.begin(async (tx) => {
    const [c] = await tx<{ id: number }[]>`insert into carts (user_id, store_code, shopping_list_id, status, external_url, is_complete)
      values (${userId}, 'vkusvill', ${list.id}, 'link_created', ${links[0] ?? null}, false) returning id`;
    for (const l of input.lines) {
      const [sp] = await tx<{ id: number }[]>`insert into store_products (store_code, external_id, title) values ('vkusvill', ${l.externalId}, ${names.get(l.itemId)!})
        on conflict (store_code, external_id) do update set updated_at = now() returning id`;
      await tx`insert into cart_items (cart_id, store_product_id, quantity, price_kopecks, status) values (${c!.id}, ${sp!.id}, ${l.quantity}, ${l.expectedPriceKopecks}, 'matched')`;
    }
    await tx`insert into store_events (user_id, store_code, kind, cart_id) values (${userId}, 'vkusvill', 'cart_link_created', ${c!.id})`;
    return c!.id;
  });
  return { cartId, links, priceChanges };
}
