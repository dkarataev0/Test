import { z } from "zod";
import { body, handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { paymentsAll } from "@/server/repo/admin";
import { refund } from "@/server/telegram/payments";

export const GET = handler(async (req) => { await requireAdmin(req); return paymentsAll(); });

export const POST = handler(async (req) => {
  const u = await requireAdmin(req, ["owner", "admin"]);
  const { paymentId } = await body(req, z.object({ paymentId: z.number().int().positive() }));
  await refund(paymentId, u.id);
  return paymentsAll();
});
