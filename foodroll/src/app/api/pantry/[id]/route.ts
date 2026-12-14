import { z } from "zod";
import { body, handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { deletePantryItem, pantryStatus, updatePantryItem } from "@/server/repo/pantry";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  const id = idParam.parse((await ctx.params).id);
  await updatePantryItem(u.id, id, await body(req, z.object({ status: pantryStatus.optional(), quantity: z.number().nonnegative().max(1e6).nullable().optional() })));
  return { ok: true };
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const u = await requireUser(req);
  await deletePantryItem(u.id, idParam.parse((await ctx.params).id));
  return { ok: true };
});
