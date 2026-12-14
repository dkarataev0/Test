import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { activeCooking, startCooking, track } from "@/server/repo/activity";

export const GET = handler(async (req) => ({ session: await activeCooking((await requireUser(req)).id) }));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const b = await body(req, z.object({ recipeId: z.number().int().positive(), servings: z.number().int().min(1).max(20) }));
  const session = await startCooking(u.id, b.recipeId, b.servings);
  await track(u.id, "cook_started", { recipeId: b.recipeId });
  return { session };
});
