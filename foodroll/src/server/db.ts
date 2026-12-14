import "server-only";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql<Record<string, never>>;
const g = globalThis as unknown as { __foodrollSql?: Sql };

/** Один пул на процесс. prepare:false. Для Supabase используйте session pooler (порт 5432): в transaction mode параллельные запросы зависают. */
export function db(): Sql {
  if (!g.__foodrollSql) {
    g.__foodrollSql = postgres(env().DATABASE_URL, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idle_timeout: 20,
      prepare: false,
      onnotice: () => {},
      // id (bigserial) безопасно помещаются в Number; numeric (количества, КБЖУ) — тоже. Деньги хранятся целыми копейками.
      types: {
        bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
        numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      },
      transform: { undefined: null },
    }) as unknown as Sql;
  }
  return g.__foodrollSql;
}
