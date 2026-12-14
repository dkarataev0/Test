import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { audit, integrationsAll } from "@/server/repo/admin";
import { checkIntegration } from "@/server/stores/registry";

export const GET = handler(async (req) => { await requireAdmin(req); return integrationsAll(); });

/** Реальная проверка интеграции: статус verified ставится только при успешном ответе сервера магазина. */
export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin"]);
  const { store } = await body(req, z.object({ store: z.string().max(32) }));
  const r = await checkIntegration(store);
  await audit(u.id, "check", "integration", store, r);
  return { result: r, integrations: await integrationsAll() };
});
