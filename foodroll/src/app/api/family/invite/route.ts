import { handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { createInvite } from "@/server/repo/family";
import { env } from "@/server/env";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const inv = await createInvite(u.id);
  const bot = env().TELEGRAM_BOT_USERNAME;
  return { ...inv, link: bot ? `https://t.me/${bot}?startapp=join_${inv.token}` : `${env().APP_URL}/?join=${inv.token}` };
});
