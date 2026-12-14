import { ApiError, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { env } from "@/server/env";
import { db } from "@/server/db";
import { audit } from "@/server/repo/admin";
import { invalidateCatalog } from "@/server/catalog";

const MAX = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Загрузка фото рецепта в Supabase Storage (multipart: recipeId, license, file). Без настроек Storage — 503. */
export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin", "editor"]);
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STORAGE_BUCKET } = env();
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new ApiError(503, "Хранилище не настроено (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)");
  const form = await req.formData();
  const recipeId = Number(form.get("recipeId"));
  const license = String(form.get("license") ?? "").trim();
  const file = form.get("file");
  if (!Number.isSafeInteger(recipeId) || recipeId <= 0) throw new ApiError(400, "recipeId");
  if (license.length < 3) throw new ApiError(400, "Укажите автора/лицензию фото");
  if (!(file instanceof File) || !TYPES[file.type] || file.size > MAX) throw new ApiError(400, "Нужен JPEG/PNG/WebP до 5 МБ");
  const path = `recipes/${recipeId}/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`, {
    method: "POST", headers: { authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, "content-type": file.type, "x-upsert": "false" }, body: file,
  });
  if (!res.ok) throw new ApiError(502, `Хранилище ответило ${res.status}`);
  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
  const [{ n } = { n: 0 }] = await db()<{ n: number }[]>`select count(*)::int as n from recipe_images where recipe_id = ${recipeId}`;
  await db()`insert into recipe_images (recipe_id, storage_path, is_cover, license) values (${recipeId}, ${publicUrl}, ${n === 0}, ${license})`;
  await audit(u.id, "upload", "recipe_image", recipeId);
  invalidateCatalog();
  return { url: publicUrl };
});
