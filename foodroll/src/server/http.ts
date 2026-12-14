import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

/** Обёртка route handler: единый формат ошибок, без утечки стека клиенту. */
export function handler<C = unknown>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const data = await fn(req, ctx);
      if (data instanceof Response) return data;
      return NextResponse.json(data ?? { ok: true });
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      if (e instanceof z.ZodError) return NextResponse.json({ error: "Некорректные данные", issues: e.issues.map((i) => ({ path: i.path, message: i.message })) }, { status: 400 });
      console.error("[api]", req.method, new URL(req.url).pathname, e);
      return NextResponse.json({ error: "Внутренняя ошибка. Попробуйте ещё раз." }, { status: 500 });
    }
  };
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try { json = await req.json(); } catch { throw new ApiError(400, "Ожидался JSON"); }
  return schema.parse(json);
}

export function query<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  return schema.parse(Object.fromEntries(new URL(req.url).searchParams));
}

export const idParam = z.coerce.number().int().positive();
