import { ApiError, body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { currentPlan, generatePlan, generateSchema } from "@/server/repo/plans";
import { limitsFor } from "@/server/pro";
import { track } from "@/server/repo/activity";

export const GET = handler(async (req) => ({ plan: await currentPlan((await requireUser(req)).id) }));

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const input = await body(req, generateSchema);
  const { limits } = await limitsFor(u.id);
  if (limits && input.days > limits.menuDays) throw new ApiError(402, `В бесплатной версии меню — до ${limits.menuDays} дней. PRO снимает ограничение.`, "pro_required");
  const plan = await generatePlan(u.id, input);
  await track(u.id, "plan_generated", { days: input.days });
  return { plan };
});
