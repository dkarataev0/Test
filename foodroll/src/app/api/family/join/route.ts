import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { joinFamily } from "@/server/repo/family";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`join:${u.id}`, 10, 3600);
  const { token } = await body(req, z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{10,40}$/) }));
  return { family: await joinFamily(u.id, token) };
});
