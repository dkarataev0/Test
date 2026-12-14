import { z } from "zod";
import { ApiError, handler, query } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { recipeDetail } from "@/server/recipes";
import { recordOpen } from "@/server/repo/activity";

const q = z.object({ servings: z.coerce.number().int().min(1).max(20).optional(), track: z.enum(["1", "0"]).optional() });

export const GET = handler(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const u = await requireUser(req);
  const { slug } = await ctx.params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) throw new ApiError(404, "Рецепт не найден");
  const { servings, track } = query(req, q);
  const d = await recipeDetail(slug, u.id, servings);
  if (track === "1") await recordOpen(u.id, d.id);
  return d;
});
