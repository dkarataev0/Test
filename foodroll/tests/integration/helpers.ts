import { signInitData } from "@/server/auth/telegram";
import { requireUser } from "@/server/auth/session";

export function initDataFor(user: { id: number; first_name: string }, authDate = Math.floor(Date.now() / 1000)) {
  const p = new URLSearchParams();
  p.set("auth_date", String(authDate));
  p.set("query_id", "AAE-test");
  p.set("user", JSON.stringify(user));
  p.set("hash", signInitData(p, process.env.TELEGRAM_BOT_TOKEN!));
  return p.toString();
}

export const reqWith = (authorization: string) => new Request("http://test/api/me", { headers: { authorization } });

let next = 900_000;
export async function newUser(name = "Тест") {
  const id = next++;
  return requireUser(reqWith(`tma ${initDataFor({ id, first_name: name })}`));
}
