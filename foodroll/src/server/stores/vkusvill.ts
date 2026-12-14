import "server-only";
import { z } from "zod";
import { McpClient } from "./mcp";
import type { Capability, CartLine, StoreAdapter, StoreProduct } from "./types";
import { env } from "../env";

/**
 * Адаптер ВкусВилла через официальный MCP-сервер для ИИ-агентов.
 * Инструменты по публичному описанию: vkusvill_products_search, vkusvill_product_details, vkusvill_cart_link_create.
 * Корзина создаётся ссылкой (до 20 позиций), заказ и оплату пользователь оформляет сам на сайте ВкусВилла.
 * Форма ответа инструментов документирована неполно, поэтому парсинг терпимый, а неожиданные данные отбрасываются.
 */
const TOOLS = { search: "vkusvill_products_search", cart: "vkusvill_cart_link_create" } as const;
export const VKUSVILL_CART_LIMIT = 20;

const productSchema = z.object({
  xml_id: z.union([z.string(), z.number()]).optional(),
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string().optional(),
  title: z.string().optional(),
  price: z.union([z.number(), z.string(), z.object({ current: z.union([z.number(), z.string()]).optional() }).passthrough()]).optional(),
  weight: z.union([z.string(), z.number()]).optional(),
  unit: z.string().optional(),
  url: z.string().optional(),
  link: z.string().optional(),
  image: z.string().optional(),
  images: z.array(z.string()).optional(),
  rating: z.union([z.number(), z.string()]).optional(),
}).passthrough();

function rubToKopecks(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".").replace(/[^\d.]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** «500 г», «1 л», «0.9 кг», «10 шт» → базовые единицы. */
export function parsePackage(s: string | undefined): { amount: number; unit: "g" | "ml" | "pcs" } | null {
  if (!s) return null;
  const m = String(s).toLowerCase().replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(кг|г|гр|л|мл|шт)/);
  if (!m) return null;
  const n = Number(m[1]);
  switch (m[2]) {
    case "кг": return { amount: n * 1000, unit: "g" };
    case "г": case "гр": return { amount: n, unit: "g" };
    case "л": return { amount: n * 1000, unit: "ml" };
    case "мл": return { amount: n, unit: "ml" };
    default: return { amount: n, unit: "pcs" };
  }
}

export function normalizeProducts(raw: unknown): StoreProduct[] {
  const arr = Array.isArray(raw) ? raw : (raw as { products?: unknown[]; items?: unknown[]; data?: unknown[] } | null)?.products
    ?? (raw as { items?: unknown[] } | null)?.items ?? (raw as { data?: unknown[] } | null)?.data ?? [];
  const out: StoreProduct[] = [];
  for (const item of arr) {
    const p = productSchema.safeParse(item);
    if (!p.success) continue;
    const d = p.data;
    const externalId = String(d.xml_id ?? d.id ?? "");
    const title = d.name ?? d.title ?? "";
    if (!externalId || !title) continue;
    const priceRaw = typeof d.price === "object" && d.price !== null ? (d.price as { current?: unknown }).current : d.price;
    const pkg = parsePackage(typeof d.weight === "number" ? `${d.weight} ${d.unit ?? ""}` : d.weight ?? title);
    out.push({
      externalId, title, priceKopecks: rubToKopecks(priceRaw), packageAmount: pkg?.amount ?? null, packageUnit: pkg?.unit ?? null,
      url: d.url ?? d.link ?? null, imageUrl: d.image ?? d.images?.[0] ?? null, rating: d.rating === undefined ? null : Number(d.rating) || null,
    });
  }
  return out;
}

export class VkusvillAdapter implements StoreAdapter {
  code = "vkusvill";
  private client: McpClient | null;
  constructor() {
    const url = env().VKUSVILL_MCP_URL;
    this.client = url ? new McpClient(url, env().VKUSVILL_MCP_TOKEN || null) : null;
  }
  capabilities(): Capability[] {
    return this.client ? ["product_search", "prices", "cart_link"] : [];
  }
  async healthCheck() {
    if (!this.client) return { ok: false, message: "VKUSVILL_MCP_URL не задан. Получите доступ по условиям подключения ИИ-агентов ВкусВилла.", capabilities: [] as Capability[] };
    try {
      const tools = await this.client.listTools();
      const caps: Capability[] = [];
      if (tools.includes(TOOLS.search)) caps.push("product_search", "prices");
      if (tools.includes(TOOLS.cart)) caps.push("cart_link");
      const ok = caps.includes("product_search") && caps.includes("cart_link");
      return { ok, message: ok ? `Доступны инструменты: ${tools.join(", ")}` : `Нужные инструменты не найдены: ${tools.join(", ") || "пусто"}`, capabilities: caps };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : "ошибка соединения", capabilities: [] as Capability[] };
    }
  }
  async searchProducts(query: string, limit: number): Promise<StoreProduct[]> {
    if (!this.client) throw new Error("ВкусВилл не настроен");
    const raw = await this.client.call(TOOLS.search, { q: query, page: 1, sort: "popularity" });
    return normalizeProducts(raw).slice(0, limit);
  }
  async createCartLinks(lines: CartLine[]): Promise<string[]> {
    if (!this.client) throw new Error("ВкусВилл не настроен");
    const links: string[] = [];
    for (let i = 0; i < lines.length; i += VKUSVILL_CART_LIMIT) {
      const chunk = lines.slice(i, i + VKUSVILL_CART_LIMIT);
      const raw = await this.client.call(TOOLS.cart, { products: chunk.map((l) => ({ xml_id: l.externalId, q: l.quantity })) });
      const url = typeof raw === "string" ? raw.match(/https:\/\/vkusvill\.ru\/\S+/)?.[0] : (raw as { url?: string; link?: string } | null)?.url ?? (raw as { link?: string } | null)?.link;
      if (!url || !url.startsWith("https://vkusvill.ru/")) throw new Error("ВкусВилл не вернул ссылку на корзину");
      links.push(url);
    }
    return links;
  }
}
