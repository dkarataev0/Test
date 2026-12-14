import { z } from "zod";
import { handler, query } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listRecipes } from "@/server/recipes";

const q = z.object({
  q: z.string().max(100).optional(),
  category: z.string().max(32).optional(),
  maxMinutes: z.coerce.number().int().positive().max(600).optional(),
  maxCostRub: z.coerce.number().int().positive().max(10000).optional(),
  tag: z.string().max(40).optional(),
  difficulty: z.coerce.number().int().min(1).max(3).optional(),
  fromPantry: z.enum(["1", "0"]).optional().transform((v) => v === "1"),
  ignoreProfile: z.enum(["1", "0"]).optional().transform((v) => v === "1"),
  sort: z.enum(["relevance", "fast", "cheap", "light"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

export const GET = handler(async (req) => {
  const u = await requireUser(req);
  return listRecipes(u.id, query(req, q));
});
