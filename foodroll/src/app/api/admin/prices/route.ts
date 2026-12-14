import { z } from "zod";
import { body, handler, query } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { deletePrice, listPrices, parsePriceCsv, priceSchema, savePrices } from "@/server/repo/admin";

export const GET = handler(async (req) => { await requireAdmin(req); return listPrices(); });

/** JSON {rows:[...]} или CSV {csv:"..."}. Источник и дата обязательны — без них цена не принимается. */
export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin", "editor"]);
  const b = await body(req, z.union([z.object({ rows: z.array(priceSchema).min(1).max(2000) }), z.object({ csv: z.string().min(5).max(500_000) })]));
  return { saved: await savePrices(u.id, "csv" in b ? parsePriceCsv(b.csv) : b.rows) };
});

export const DELETE = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin"]);
  const q = query(req, z.object({ id: z.coerce.number().int().positive().optional(), demo: z.enum(["1"]).optional() }));
  await deletePrice(u.id, q.id ?? 0, q.demo === "1");
  return { ok: true };
});
