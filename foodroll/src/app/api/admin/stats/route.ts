import { handler } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { stats } from "@/server/repo/admin";

export const GET = handler(async (req) => { await requireAdmin(req); return stats(); });
