import "server-only";
import { db } from "../db";
import type { Capability, StoreAdapter } from "./types";
import { VkusvillAdapter } from "./vkusvill";

class LinkOutAdapter implements StoreAdapter {
  constructor(public code: string) {}
  capabilities(): Capability[] { return ["link_out"]; }
  async healthCheck() { return { ok: true, message: "Переход на сайт магазина. Корзину пользователь собирает сам.", capabilities: ["link_out"] as Capability[] }; }
}

export function adapterFor(code: string, adapter: string): StoreAdapter {
  if (adapter === "vkusvill_mcp") return new VkusvillAdapter();
  return new LinkOutAdapter(code);
}

export interface StoreInfo {
  code: string; title: string; websiteUrl: string; priority: number;
  status: string; capabilities: Capability[]; notes: string | null; lastCheckedAt: string | null;
  /** Что может сделать пользователь прямо сейчас */
  mode: "cart_link" | "link_out";
}

/** Магазины с проверенными возможностями. cart_link включается только после успешной проверки (status = verified) и флага. */
export async function listStores(): Promise<StoreInfo[]> {
  const rows = await db()<{ code: string; title: string; website_url: string; priority: number; adapter: string; status: string; capabilities: string[]; notes: string | null; last_checked_at: Date | null; flag: boolean | null }[]>`
    select s.code, s.title, s.website_url, s.priority, i.adapter, i.status, i.capabilities, i.notes, i.last_checked_at,
      (select enabled from feature_flags where key = 'store_' || s.code) as flag
    from stores s join store_integrations i on i.store_code = s.code where s.is_enabled order by s.priority`;
  return rows.map((r) => {
    const caps = r.capabilities as Capability[];
    const cartReady = r.status === "verified" && caps.includes("cart_link") && r.flag === true;
    return {
      code: r.code, title: r.title, websiteUrl: r.website_url, priority: r.priority, status: r.status, capabilities: cartReady ? caps : ["link_out"],
      notes: r.notes, lastCheckedAt: r.last_checked_at?.toISOString() ?? null, mode: cartReady ? "cart_link" : "link_out",
    };
  });
}

export async function checkIntegration(code: string): Promise<{ ok: boolean; message: string }> {
  const [r] = await db()<{ adapter: string }[]>`select adapter from store_integrations where store_code = ${code}`;
  if (!r) throw new Error("unknown store");
  const res = await adapterFor(code, r.adapter).healthCheck();
  await db()`update store_integrations set status = ${res.ok ? (r.adapter === "link_out" ? "configured" : "verified") : r.adapter === "link_out" ? "configured" : "failing"},
    capabilities = ${res.capabilities}, last_checked_at = now(), last_error = ${res.ok ? null : res.message}, updated_at = now() where store_code = ${code}`;
  return { ok: res.ok, message: res.message };
}
