import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { consume, consumeSchema } from "@/server/repo/pantry";

/** Списание продуктов — только позиции, которые пользователь подтвердил на экране завершения готовки. */
export const POST = handler(async (req) => {
  const u = await requireUser(req);
  return { changed: await consume(u.id, await body(req, consumeSchema)) };
});
