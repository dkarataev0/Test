import { handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { aiUsage } from "@/server/repo/admin";
import { env } from "@/server/env";

export const GET = handler(async (req) => {
  await requireAdmin(req);
  return { configured: Boolean(env().OPENAI_API_KEY), model: env().OPENAI_MODEL, monthlyBudgetUsd: env().AI_MONTHLY_BUDGET_USD, usage: await aiUsage() };
});
