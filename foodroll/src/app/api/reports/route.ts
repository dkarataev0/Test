import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { addReport, reportSchema } from "@/server/repo/activity";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`rep:${u.id}`, 10, 3600);
  await addReport(u.id, await body(req, reportSchema));
  return { ok: true };
});
