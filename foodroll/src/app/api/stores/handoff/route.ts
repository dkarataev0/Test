import { z } from "zod";
import { ApiError, body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listStores } from "@/server/stores/registry";
import { getList, listAsText } from "@/server/repo/shopping";
import { db } from "@/server/db";
import { formatAmount, type BaseUnit } from "@/domain/units";

/** Резервный режим: текст списка для копирования + официальный адрес магазина. Переход ≠ заказ. */
export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const b = await body(req, z.object({ store: z.string().max(32), kind: z.enum(["link_open", "list_copied"]) }));
  const store = (await listStores()).find((s) => s.code === b.store);
  if (!store) throw new ApiError(404, "Магазин не найден");
  const list = await getList(u.id);
  await db()`insert into store_events (user_id, store_code, kind) values (${u.id}, ${store.code}, ${b.kind})`;
  return { url: store.websiteUrl, text: listAsText(list, (a, unit) => (unit ? formatAmount(a, unit as BaseUnit) : String(a))) };
});
