import { handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { deleteAccount, flags, getPreferences, getSettings } from "@/server/repo/users";
import { limitsFor } from "@/server/pro";
import { getFamily } from "@/server/repo/family";
import { activeCooking } from "@/server/repo/activity";
import { env, isDemo } from "@/server/env";

export const GET = handler(async (req) => {
  const u = await requireUser(req);
  const [preferences, settings, pro, featureFlags, family, cooking] = await Promise.all([
    getPreferences(u.id), getSettings(u.id), limitsFor(u.id), flags(), getFamily(u.id), activeCooking(u.id),
  ]);
  return { user: u, preferences, settings, pro, flags: featureFlags, family: family ? { id: family.id, name: family.name, members: family.members.length } : null, cooking, demo: isDemo() && u.isDemo, notifyTimeSelectable: env().NOTIFY_SCHEDULE === "hourly" };
});

export const DELETE = handler(async (req) => {
  const u = await requireUser(req);
  await deleteAccount(u.id);
  return { ok: true };
});
