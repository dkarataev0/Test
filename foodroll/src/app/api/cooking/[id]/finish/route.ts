import { z } from "zod";
import { body, handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { finishCooking, track } from "@/server/repo/activity";

export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  const { rating } = await body(req, z.object({ rating: z.number().int().min(1).max(5).nullable() }));
  const r = await finishCooking(u.id, idParam.parse((await ctx.params).id), rating);
  await track(u.id, "cook_finished", { recipeId: r.recipeId });
  return r;
});
