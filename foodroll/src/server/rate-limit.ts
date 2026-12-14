import "server-only";
import { db } from "./db";
import { ApiError } from "./http";

/** Fixed-window лимит в PostgreSQL: работает между serverless-инстансами. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const sql = db();
  const [row] = await sql<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count`;
  if (row && row.count > limit) throw new ApiError(429, "Слишком много запросов, попробуйте чуть позже", "rate_limited");
}
