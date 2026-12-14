import { z } from "zod";
import { handler, query } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { parseFreeText } from "@/server/repo/pantry";
import { rateLimit } from "@/server/rate-limit";

/**
 * Штрихкод → название товара через открытую базу Open Food Facts (https://world.openfoodfacts.org, ODbL).
 * Покрытие российских товаров неполное: если товар не найден, пользователь вводит название сам.
 */
export const GET = handler(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`bc:${u.id}`, 30, 600);
  const { code } = query(req, z.object({ code: z.string().regex(/^\d{8,14}$/) }));
  let name: string | null = null;
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_ru,generic_name_ru`, {
      headers: { "user-agent": "FoodRoll/0.1 (telegram mini app)" }, signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const j = (await res.json()) as { status?: number; product?: { product_name_ru?: string; generic_name_ru?: string; product_name?: string } };
      if (j.status === 1) name = j.product?.generic_name_ru || j.product?.product_name_ru || j.product?.product_name || null;
    }
  } catch { name = null; }
  if (!name) return { found: false, items: [] };
  return { found: true, productName: name, items: await parseFreeText(name) };
});
