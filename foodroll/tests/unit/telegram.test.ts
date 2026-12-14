import { describe, expect, it } from "vitest";
import { signInitData, verifyInitData } from "@/server/auth/telegram";

const TOKEN = "123456:TEST-token";
function make(over: Record<string, string> = {}, token = TOKEN): string {
  const p = new URLSearchParams({
    auth_date: "1765700000",
    query_id: "AAE",
    user: JSON.stringify({ id: 42, first_name: "Анна", username: "anna" }),
    ...over,
  });
  p.set("hash", signInitData(p, token));
  return p.toString();
}

describe("verifyInitData", () => {
  const now = 1765700100;
  it("accepts correctly signed data", () => {
    const r = verifyInitData(make(), TOKEN, 86400, now);
    expect(r.ok && r.user.id).toBe(42);
  });
  it("rejects data signed with another token", () => {
    expect(verifyInitData(make({}, "other:token"), TOKEN, 86400, now)).toEqual({ ok: false, reason: "bad_hash" });
  });
  it("rejects tampered user id", () => {
    const raw = make().replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":43'));
    expect(verifyInitData(raw, TOKEN, 86400, now).ok).toBe(false);
  });
  it("rejects expired auth_date", () => {
    expect(verifyInitData(make(), TOKEN, 60, now + 1000)).toEqual({ ok: false, reason: "expired" });
  });
  it("rejects missing hash and missing token", () => {
    expect(verifyInitData("auth_date=1", TOKEN, 60, now).ok).toBe(false);
    expect(verifyInitData(make(), "", 60, now)).toEqual({ ok: false, reason: "no_token" });
  });
  it("rejects invalid user json even if signed", () => {
    expect(verifyInitData(make({ user: "{bad" }), TOKEN, 86400, now)).toEqual({ ok: false, reason: "bad_user" });
  });
});
