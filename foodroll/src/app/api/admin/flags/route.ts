import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { flagsAll, setFlag } from "@/server/repo/admin";

export const GET = handler(async (req) => { await requireAdmin(req); return flagsAll(); });

export const PATCH = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin"]);
  const b = await body(req, z.object({ key: z.string().max(40), enabled: z.boolean() }));
  await setFlag(u.id, b.key, b.enabled);
  return flagsAll();
});
