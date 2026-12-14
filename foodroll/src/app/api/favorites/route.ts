import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { favorites, setFavorite } from "@/server/repo/activity";
import { limitsFor } from "@/server/pro";

export const GET = handler(async (req) => favorites((await requireUser(req)).id));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const b = await body(req, z.object({ recipeId: z.number().int().positive(), on: z.boolean() }));
  const { limits } = await limitsFor(u.id);
  await setFavorite(u.id, b.recipeId, b.on, limits?.favorites ?? null);
  return { ok: true };
});
