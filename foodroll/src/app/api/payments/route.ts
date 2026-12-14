import { z } from "zod";
import { ApiError, body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { activeTariffs, createInvoice, paymentHistory } from "@/server/telegram/payments";
import { limitsFor } from "@/server/pro";
import { flags } from "@/server/repo/users";
import { rateLimit } from "@/server/rate-limit";
import { track } from "@/server/repo/activity";

export const GET = handler(async (req) => {
  const u = await requireUser(req);
  const [tariffs, history, pro, f] = await Promise.all([activeTariffs(), paymentHistory(u.id), limitsFor(u.id), flags()]);
  return { enabled: Boolean(f.payments), tariffs, history, pro };
});

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  if (!(await flags()).payments) throw new ApiError(503, "Оплата пока не подключена");
  if (u.isDemo) throw new ApiError(403, "В демо-режиме оплата отключена");
  await rateLimit(`inv:${u.id}`, 10, 600);
  const { tariff } = await body(req, z.object({ tariff: z.string().max(32) }));
  const inv = await createInvoice(u.id, tariff);
  await track(u.id, "invoice_opened", { tariff });
  return { url: inv.url };
});
