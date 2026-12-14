import { handler, idParam } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { removeMember } from "@/server/repo/family";

export const DELETE = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  await removeMember(u.id, idParam.parse((await ctx.params).id));
  return { ok: true };
});
