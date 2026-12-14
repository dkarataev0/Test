import { z } from "zod";
import { body, handler, query } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { adminRecipes, recipeImportSchema, saveRecipe } from "@/server/repo/admin";

export const GET = handler(async (req) => {
  await requireAdmin(req);
  const p = query(req, z.object({ q: z.string().max(100).default(""), status: z.enum(["draft", "review", "published", "archived"]).optional() }));
  return adminRecipes(p.q, p.status ?? null);
});

/** Создание или импорт (JSON-массив). Все импортированные рецепты попадают в черновики. */
export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin", "editor"]);
  const b = await body(req, z.object({ recipes: z.array(recipeImportSchema).min(1).max(200) }));
  const ids: number[] = [];
  for (const r of b.recipes) ids.push(await saveRecipe(u.id, r, "draft"));
  return { ids };
});
