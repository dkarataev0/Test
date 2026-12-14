import { z } from "zod";
import { handler, query } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { searchIngredients } from "@/server/repo/pantry";
import { db } from "@/server/db";

export const GET = handler(async (req) => {
  await requireUser(req);
  const p = query(req, z.object({ q: z.string().max(60).default(""), ids: z.string().regex(/^\d+(,\d+){0,99}$/).optional() }));
  if (p.ids) {
    return db()<{ id: number; name: string; baseUnit: string; shopCategory: string }[]>`
      select id, name, base_unit as "baseUnit", shop_category as "shopCategory" from ingredients where id = any(${p.ids.split(",").map(Number)})`;
  }
  return searchIngredients(p.q);
});
