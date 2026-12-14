import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { eventSchema, track } from "@/server/repo/activity";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`ev:${u.id}`, 120, 60);
  const e = await body(req, eventSchema);
  await track(u.id, e.name, e.props ?? {});
  return { ok: true };
});
