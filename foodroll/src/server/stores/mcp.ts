import "server-only";
/**
 * Минимальный клиент MCP (Streamable HTTP, JSON-RPC 2.0): initialize → tools/list | tools/call.
 * Ответ сервера может прийти как application/json или text/event-stream — обрабатываем оба.
 */
export class McpError extends Error {}

export class McpClient {
  private sessionId: string | null = null;
  private nextId = 1;
  private initialized = false;
  constructor(private url: string, private token: string | null, private timeoutMs = 15_000) {}

  private async rpc(method: string, params: unknown, notify = false): Promise<unknown> {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const id = notify ? undefined : this.nextId++;
    const res = await fetch(this.url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(id !== undefined ? { id } : {}) }), signal: AbortSignal.timeout(this.timeoutMs) });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    if (notify) return null;
    if (!res.ok) throw new McpError(`MCP HTTP ${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    const text = await res.text();
    let msg: { result?: unknown; error?: { message: string } } | undefined;
    if (ct.includes("text/event-stream")) {
      for (const line of text.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const parsed = JSON.parse(line.slice(5).trim()) as { id?: number; result?: unknown; error?: { message: string } };
        if (parsed.id === id) { msg = parsed; break; }
      }
    } else {
      msg = JSON.parse(text);
    }
    if (!msg) throw new McpError("MCP: пустой ответ");
    if (msg.error) throw new McpError(`MCP: ${msg.error.message}`);
    return msg.result;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "foodroll", version: "0.1.0" } });
    await this.rpc("notifications/initialized", {}, true);
    this.initialized = true;
  }

  async listTools(): Promise<string[]> {
    await this.init();
    const r = (await this.rpc("tools/list", {})) as { tools?: { name: string }[] };
    return (r.tools ?? []).map((t) => t.name);
  }

  /** Возвращает structuredContent, либо JSON из первого текстового блока. */
  async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    await this.init();
    const r = (await this.rpc("tools/call", { name, arguments: args })) as { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
    if (r.isError) throw new McpError(`MCP tool ${name}: ${r.content?.[0]?.text ?? "ошибка"}`);
    if (r.structuredContent !== undefined) return r.structuredContent;
    const t = r.content?.find((c) => c.type === "text")?.text;
    if (t === undefined) return null;
    try { return JSON.parse(t); } catch { return t; }
  }
}
