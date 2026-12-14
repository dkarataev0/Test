import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { tariffsAll, updateTariff } from "@/server/repo/admin";

export const GET = handler(async (req) => { await requireAdmin(req); return tariffsAll(); });

export const PATCH = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin"]);
  const b = await body(req, z.object({ code: z.string().max(32), stars: z.number().int().min(1).max(100000).optional(), title: z.string().min(2).max(60).optional(), isActive: z.boolean().optional() }));
  await updateTariff(u.id, b.code, b);
  return tariffsAll();
});
