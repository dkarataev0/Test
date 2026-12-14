import "server-only";
import { z } from "zod";
import { db } from "../db";
import { env } from "../env";
import { ApiError } from "../http";

/**
 * Абстракция ИИ-провайдера. ИИ — фоновый помощник, а не чат: только структурированные
 * JSON-ответы, проверка Zod на сервере, лимиты и учёт стоимости. Без ключа функции выключены,
 * остальное приложение работает.
 */
export interface AiProvider {
  name: string;
  model: string;
  json<T extends z.ZodType>(opts: { feature: string; system: string; user: string; image?: { base64: string; mime: string }; schema: T; schemaName: string; jsonSchema: Record<string, unknown> }): Promise<{ data: z.infer<T>; inputTokens: number; outputTokens: number }>;
}

// Цены за 1M токенов в микро-USD (обновлять в админке/коде при смене модели).
const PRICE_PER_MTOK: Record<string, { in: number; out: number }> = {
  "gpt-4o-mini": { in: 150_000, out: 600_000 },
  "gpt-4.1-mini": { in: 400_000, out: 1_600_000 },
};

class OpenAiProvider implements AiProvider {
  name = "openai";
  constructor(private key: string, public model: string) {}
  async json<T extends z.ZodType>(o: Parameters<AiProvider["json"]>[0] & { schema: T }) {
    const content: unknown[] = [{ type: "text", text: o.user }];
    if (o.image) content.push({ type: "image_url", image_url: { url: `data:${o.image.mime};base64,${o.image.base64}`, detail: "low" } });
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model, temperature: 0,
        messages: [{ role: "system", content: o.system }, { role: "user", content }],
        response_format: { type: "json_schema", json_schema: { name: o.schemaName, strict: true, schema: o.jsonSchema } },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const j = (await res.json()) as { choices: { message: { content: string | null; refusal?: string | null } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    const msg = j.choices[0]?.message;
    if (!msg?.content) throw new Error(msg?.refusal ?? "пустой ответ");
    const data = o.schema.parse(JSON.parse(msg.content)); // ответ модели не доверяем без проверки
    return { data, inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0 };
  }
}

export function aiProvider(): AiProvider | null {
  const key = env().OPENAI_API_KEY;
  return key ? new OpenAiProvider(key, env().OPENAI_MODEL) : null;
}

/** Обёртка: флаг, лимит пользователя в день, месячный бюджет, журнал ai_requests. */
export async function runAi<T extends z.ZodType>(userId: number, perDayLimit: number, o: Parameters<AiProvider["json"]>[0] & { schema: T }): Promise<z.infer<T>> {
  const p = aiProvider();
  const sql = db();
  const [flag] = await sql<{ enabled: boolean }[]>`select enabled from feature_flags where key = 'ai_recognition'`;
  if (!p || !flag?.enabled) throw new ApiError(503, "Распознавание сейчас недоступно. Добавьте продукты вручную.", "ai_disabled");
  const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from ai_requests where user_id = ${userId} and created_at > now() - interval '1 day' and status = 'ok'`;
  if (n >= perDayLimit) throw new ApiError(429, "Лимит распознаваний на сегодня исчерпан", "ai_limit");
  const [{ spent } = { spent: 0 }] = await sql<{ spent: number }[]>`select coalesce(sum(cost_micro_usd), 0)::bigint as spent from ai_requests where created_at > date_trunc('month', now())`;
  if (Number(spent) >= env().AI_MONTHLY_BUDGET_USD * 1_000_000) {
    await sql`insert into ai_requests (user_id, feature, provider, model, status, error) values (${userId}, ${o.feature}, ${p.name}, ${p.model}, 'limit', 'monthly budget')`;
    throw new ApiError(503, "Распознавание временно недоступно. Добавьте продукты вручную.", "ai_budget");
  }
  try {
    const r = await p.json(o);
    const price = PRICE_PER_MTOK[p.model] ?? { in: 1_000_000, out: 4_000_000 };
    const cost = Math.ceil((r.inputTokens * price.in + r.outputTokens * price.out) / 1_000_000);
    await sql`insert into ai_requests (user_id, feature, provider, model, input_tokens, output_tokens, cost_micro_usd, status) values (${userId}, ${o.feature}, ${p.name}, ${p.model}, ${r.inputTokens}, ${r.outputTokens}, ${cost}, 'ok')`;
    return r.data;
  } catch (e) {
    await sql`insert into ai_requests (user_id, feature, provider, model, status, error) values (${userId}, ${o.feature}, ${p.name}, ${p.model}, 'error', ${e instanceof Error ? e.message.slice(0, 300) : "error"})`;
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "Не удалось распознать. Попробуйте ещё раз или добавьте вручную.", "ai_error");
  }
}

export const recognizedSchema = z.object({
  items: z.array(z.object({ name: z.string().max(80), quantity: z.number().nullable(), unit: z.enum(["g", "ml", "pcs"]).nullable(), confidence: z.number().min(0).max(1) })).max(60),
});
export const recognizedJsonSchema = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "quantity", "unit", "confidence"],
    properties: { name: { type: "string" }, quantity: { type: ["number", "null"] }, unit: { type: ["string", "null"], enum: ["g", "ml", "pcs", null] }, confidence: { type: "number" } } } } },
};
export const RECOGNIZE_SYSTEM = "Ты распознаёшь продукты питания. Верни только продукты, которые явно видны или перечислены. Название — простое русское название продукта в именительном падеже, без бренда. Если количество не видно, quantity = null. Не придумывай. confidence — твоя уверенность 0..1.";
