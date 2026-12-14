"use client";
import { initData } from "./telegram";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public data?: unknown) { super(message); }
}

/** Все запросы несут initData; сервер проверяет подпись. Вне Telegram — заголовок demo (работает только при DEMO_MODE). */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const data = initData();
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: { authorization: data ? `tma ${data}` : "demo", ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new HttpError(res.status, json.error ?? "Ошибка сети. Проверьте подключение.", json.code, json);
  return json as T;
}

export const get = <T,>(path: string) => api<T>(path);
export const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const del = <T,>(path: string) => api<T>(path, { method: "DELETE" });

export function track(name: string, props?: Record<string, string | number | boolean>): void {
  void post("/events", { name, props }).catch(() => {});
}
