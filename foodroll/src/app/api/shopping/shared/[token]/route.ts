import { ApiError, handler } from "@/server/http";
import { listByShareToken } from "@/server/repo/shopping";
import { rateLimit } from "@/server/rate-limit";

/** Публичный просмотр списка по секретной ссылке (только чтение). */
export const GET = handler(async (req, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw new ApiError(404, "Список не найден");
  await rateLimit(`shared:${req.headers.get("x-forwarded-for")?.split(",")[0] ?? "anon"}`, 60, 60);
  const l = await listByShareToken(token);
  return { title: l.title, items: l.items.map(({ name, amount, unit, isChecked, shopCategory }) => ({ name, amount, unit, isChecked, shopCategory })) };
});
