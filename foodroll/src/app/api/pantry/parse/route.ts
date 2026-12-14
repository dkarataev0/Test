import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { parseFreeText } from "@/server/repo/pantry";
import { rateLimit } from "@/server/rate-limit";

/** Разбор текста/голоса (после распознавания речи на устройстве) — без ИИ, по справочнику. Результат только предлагается. */
export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`parse:${u.id}`, 30, 60);
  const { text } = await body(req, z.object({ text: z.string().trim().min(1).max(2000) }));
  return { items: await parseFreeText(text) };
});
