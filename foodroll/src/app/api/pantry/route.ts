import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listPantry, pantryUpsertSchema, upsertPantry } from "@/server/repo/pantry";

export const GET = handler(async (req) => listPantry((await requireUser(req)).id));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await upsertPantry(u.id, await body(req, pantryUpsertSchema));
  return listPantry(u.id);
});
