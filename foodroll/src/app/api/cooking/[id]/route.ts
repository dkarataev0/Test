import { body, handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { cookingPatchSchema, patchCooking } from "@/server/repo/activity";

export const PATCH = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  await patchCooking(u.id, idParam.parse((await ctx.params).id), await body(req, cookingPatchSchema));
  return { ok: true };
});
