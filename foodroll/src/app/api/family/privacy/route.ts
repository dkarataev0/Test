import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { setSharePreferences } from "@/server/repo/family";

export const PATCH = handler(async (req) => {
  const u = await requireUser(req);
  const { share } = await body(req, z.object({ share: z.boolean() }));
  await setSharePreferences(u.id, share);
  return { ok: true };
});
