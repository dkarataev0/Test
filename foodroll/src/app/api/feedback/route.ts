import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { addFeedback, feedbackSchema } from "@/server/repo/activity";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const b = await body(req, feedbackSchema.extend({ recipeId: z.number().int().positive() }));
  await addFeedback(u.id, b.recipeId, b);
  return { ok: true };
});
