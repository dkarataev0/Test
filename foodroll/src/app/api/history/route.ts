import { handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { history } from "@/server/repo/activity";

export const GET = handler(async (req) => history((await requireUser(req)).id));
