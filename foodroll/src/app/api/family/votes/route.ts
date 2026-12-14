import { z } from "zod";
import { body, handler, query } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { vote, voteCandidates } from "@/server/repo/family";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const GET = handler(async (req) => {
  const u = await requireUser(req);
  return voteCandidates(u.id, query(req, z.object({ date })).date);
});

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const b = await body(req, z.object({ recipeId: z.number().int().positive(), value: z.union([z.literal(1), z.literal(-1)]), date }));
  await vote(u.id, b.recipeId, b.value, b.date);
  return voteCandidates(u.id, b.date);
});
