import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { createCart, createCartSchema } from "@/server/stores/cart";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`vvcart:${u.id}`, 5, 600);
  return createCart(u.id, await body(req, createCartSchema));
});
