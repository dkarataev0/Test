import { body, handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { deletePlanItem, patchPlanItem, patchPlanItemSchema } from "@/server/repo/plans";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  return { plan: await patchPlanItem(u.id, idParam.parse((await ctx.params).id), await body(req, patchPlanItemSchema)) };
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  return { plan: await deletePlanItem(u.id, idParam.parse((await ctx.params).id)) };
});
