import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { createIngredient, ingredientSchema } from "@/server/repo/admin";

export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin", "editor"]);
  return { id: await createIngredient(u.id, await body(req, ingredientSchema)) };
});
