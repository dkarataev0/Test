import { handler } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listStores } from "@/server/stores/registry";

export const GET = handler(async (req) => { await requireUser(req); return listStores(); });
