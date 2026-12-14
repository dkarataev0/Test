import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { VkusvillAdapter } from "@/server/stores/vkusvill";

/** Локальный фейковый MCP-сервер: проверяем протокол адаптера, а НЕ работу реального ВкусВилла. */
let server: Server;
const calls: { method: string; params: unknown }[] = [];
let tools = ["vkusvill_products_search", "vkusvill_product_details", "vkusvill_cart_link_create"];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = JSON.parse(body) as { id?: number; method: string; params: { name?: string; arguments?: Record<string, unknown> } };
      calls.push({ method: msg.method, params: msg.params });
      if (msg.id === undefined) { res.writeHead(202).end(); return; }
      let result: unknown = {};
      if (msg.method === "tools/list") result = { tools: tools.map((name) => ({ name })) };
      if (msg.method === "tools/call" && msg.params.name === "vkusvill_products_search") {
        result = { content: [{ type: "text", text: JSON.stringify({ products: [
          { xml_id: 101, name: "Молоко 2,5%, 900 мл", price: { current: 92.5 }, url: "https://vkusvill.ru/goods/101" },
          { xml_id: 102, name: "Без цены", weight: "1 кг" },
          { name: "без id" },
        ] }) }] };
      }
      if (msg.method === "tools/call" && msg.params.name === "vkusvill_cart_link_create") {
        const n = (msg.params.arguments?.products as unknown[]).length;
        result = { structuredContent: { link: `https://vkusvill.ru/?share_basket=abc${n}` } };
      }
      res.writeHead(200, { "content-type": "text/event-stream", "mcp-session-id": "s1" });
      res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })}\n\n`);
    });
  });
  await new Promise<void>((r) => server.listen(54399, "127.0.0.1", r));
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("адаптер ВкусВилл MCP (фейковый сервер)", () => {
  it("healthCheck определяет возможности по списку инструментов", async () => {
    const h = await new VkusvillAdapter().healthCheck();
    expect(h.ok).toBe(true);
    expect(h.capabilities).toEqual(expect.arrayContaining(["product_search", "prices", "cart_link"]));
    expect(calls[0]?.method).toBe("initialize");
  });
  it("без инструмента корзины проверка не проходит", async () => {
    tools = ["vkusvill_products_search"];
    const h = await new VkusvillAdapter().healthCheck();
    expect(h.ok).toBe(false);
    tools = ["vkusvill_products_search", "vkusvill_product_details", "vkusvill_cart_link_create"];
  });
  it("нормализует товары: цены в копейках, без цены — null, без id — отбрасывается", async () => {
    const p = await new VkusvillAdapter().searchProducts("молоко", 10);
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ externalId: "101", priceKopecks: 9250, packageAmount: 900, packageUnit: "ml" });
    expect(p[1]).toMatchObject({ externalId: "102", priceKopecks: null, packageAmount: 1000, packageUnit: "g" });
  });
  it("корзина бьётся на части по 20 позиций", async () => {
    const lines = Array.from({ length: 25 }, (_, i) => ({ externalId: String(i + 1), quantity: 1 }));
    const links = await new VkusvillAdapter().createCartLinks(lines as never);
    expect(links).toEqual(["https://vkusvill.ru/?share_basket=abc20", "https://vkusvill.ru/?share_basket=abc5"]);
  });
});
