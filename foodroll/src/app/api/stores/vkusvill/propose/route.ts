import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { proposeCart } from "@/server/stores/cart";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`vv:${u.id}`, 10, 600);
  const { mode } = await body(req, z.object({ mode: z.enum(["cheapest", "best_match", "popular"]) }));
  return proposeCart(u.id, "vkusvill", mode);
});
