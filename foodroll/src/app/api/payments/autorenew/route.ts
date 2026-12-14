import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { setAutoRenew } from "@/server/telegram/payments";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await setAutoRenew(u.id, (await body(req, z.object({ enabled: z.boolean() }))).enabled);
  return { ok: true };
});
