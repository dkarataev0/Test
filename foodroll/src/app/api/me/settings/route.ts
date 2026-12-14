import { body, handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getSettings, settingsSchema, updateSettings } from "@/server/repo/users";

export const PATCH = handler(async (req) => {
  const u = await requireUser(req);
  await updateSettings(u.id, await body(req, settingsSchema));
  return getSettings(u.id);
});
