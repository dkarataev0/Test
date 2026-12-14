import { body, handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { deleteItem, patchItem, patchItemSchema } from "@/server/repo/shopping";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  return patchItem(u.id, idParam.parse((await ctx.params).id), await body(req, patchItemSchema));
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  await deleteItem(u.id, idParam.parse((await ctx.params).id));
  return { ok: true };
});
