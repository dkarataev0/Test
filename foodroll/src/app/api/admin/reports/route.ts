import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { reportsAll, setReportStatus } from "@/server/repo/admin";

export const GET = handler(async (req) => { await requireAdmin(req); return reportsAll(); });

export const PATCH = handler(async (req) => {
  const u = await requireAdmin(req);
  const b = await body(req, z.object({ id: z.number().int().positive(), status: z.enum(["open", "resolved", "rejected"]) }));
  await setReportStatus(u.id, b.id, b.status);
  return reportsAll();
});
