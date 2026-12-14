import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { createFamily, getFamily, leaveFamily } from "@/server/repo/family";

export const GET = handler(async (req) => ({ family: await getFamily((await requireUser(req)).id) }));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const { name } = await body(req, z.object({ name: z.string().trim().min(1).max(60) }));
  return { family: await createFamily(u.id, name) };
});

export const DELETE = handler(async (req) => {
  await leaveFamily((await requireUser(req)).id);
  return { ok: true };
});
