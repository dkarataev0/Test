import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getPreferences, preferencesSchema, updatePreferences } from "@/server/repo/users";

export const PATCH = handler(async (req) => {
  const u = await requireUser(req);
  await updatePreferences(u.id, await body(req, preferencesSchema));
  return getPreferences(u.id);
});
