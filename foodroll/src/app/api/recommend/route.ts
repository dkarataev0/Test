import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { recommendFor } from "@/server/recipes";
import { rateLimit } from "@/server/rate-limit";

const s = z.object({ category: z.string().max(32).optional(), maxMinutes: z.number().int().positive().max(600).optional(), onlyFromPantry: z.boolean().optional() });

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`rec:${u.id}`, 60, 60);
  const res = await recommendFor(u.id, await body(req, s));
  return res ?? { card: null, reasons: [] };
});
