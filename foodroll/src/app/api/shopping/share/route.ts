import { handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { shareToken } from "@/server/repo/shopping";
import { env } from "@/server/env";

export const POST = handler(async (req) => {
  const u = await requireUser(req);
  const token = await shareToken(u.id);
  return { token, url: `${env().APP_URL}/list/${token}` };
});
