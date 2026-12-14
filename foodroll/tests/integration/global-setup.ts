import postgres from "postgres";
import { migrate } from "../../scripts/migrate";
import { seed } from "../../scripts/seed";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Задайте TEST_DATABASE_URL (отдельная тестовая база — она будет очищена)");
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Имя тестовой базы должно содержать «test» — защита от очистки рабочей базы");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql.unsafe("drop schema if exists public cascade; create schema public;");
  await sql.end();
  const quiet = () => {};
  await migrate(url, quiet);
  await seed(url, { demoPrices: true }, quiet);
}
