import { z } from "zod";
import { body, handler, idParam } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { exportRecipe, setRecipeStatus } from "@/server/repo/admin";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, ctx: Ctx) => { await requireAdmin(req); return exportRecipe(idParam.parse((await ctx.params).id)); });

export const PATCH = handler(async (req, ctx: Ctx) => {
  const u = await requireAdmin(req, ["owner", "admin", "editor"]);
  const { status } = await body(req, z.object({ status: z.enum(["draft", "review", "published", "archived"]) }));
  await setRecipeStatus(u.id, idParam.parse((await ctx.params).id), status);
  return { ok: true };
});
