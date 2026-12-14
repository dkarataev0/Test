import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { markOnboarded, preferencesSchema, updatePreferences } from "@/server/repo/users";
import { track } from "@/server/repo/activity";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  await updatePreferences(u.id, await body(req, preferencesSchema));
  await markOnboarded(u.id);
  await track(u.id, "onboarding_done");
  return { ok: true };
});
