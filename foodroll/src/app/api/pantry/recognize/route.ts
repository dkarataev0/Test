import { z } from "zod";
import { ApiError, body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { RECOGNIZE_SYSTEM, recognizedJsonSchema, recognizedSchema, runAi } from "@/server/ai/provider";
import { parseFreeText } from "@/server/repo/pantry";
import { limitsFor } from "@/server/pro";
import { rateLimit } from "@/server/rate-limit";
import { db } from "@/server/db";

const MAX_BYTES = 4 * 1024 * 1024;
const s = z.object({ kind: z.enum(["photo", "receipt"]), mime: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(100).max(Math.ceil((MAX_BYTES * 4) / 3) + 4) });

/** Фото продуктов или чека → предложения. В холодильник ничего не добавляется без подтверждения пользователя. */
export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`ai:${u.id}`, 10, 3600);
  const b = await body(req, s);
  if (!/^[A-Za-z0-9+/=]+$/.test(b.base64)) throw new ApiError(400, "Некорректное изображение");
  const { limits } = await limitsFor(u.id);
  const data = await runAi(u.id, limits?.aiPerDay ?? 30, {
    feature: b.kind === "receipt" ? "receipt" : "photo", system: RECOGNIZE_SYSTEM,
    user: b.kind === "receipt" ? "Это фото кассового чека. Перечисли только продукты питания из чека." : "Перечисли продукты на фото.",
    image: { base64: b.base64, mime: b.mime }, schema: recognizedSchema, schemaName: "products", jsonSchema: recognizedJsonSchema,
  });
  const matched = await parseFreeText(data.items.map((i) => i.name).join("\n"));
  const items = data.items.map((it, idx) => ({ ...matched[idx]!, raw: it.name, quantity: matched[idx]?.ingredientId && it.unit === null ? null : it.quantity, confidence: Math.min(it.confidence, matched[idx]?.confidence ?? 0) }));
  for (const it of items)
    await db()`insert into pantry_suggestions (user_id, source, raw_name, ingredient_id, quantity, unit, confidence) values (${u.id}, ${b.kind}, ${it.raw}, ${it.ingredientId}, ${it.quantity}, ${it.unit}, ${it.confidence})`;
  return { items, needsConfirmation: true };
});
