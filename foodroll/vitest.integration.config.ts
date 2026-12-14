import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Интеграционные тесты на реальном Postgres. База из TEST_DATABASE_URL ПЕРЕСОЗДАЁТСЯ (drop schema public).
 * Пример: TEST_DATABASE_URL=postgres://postgres@localhost:5432/foodroll_test npm run test:integration
 */
const url = process.env.TEST_DATABASE_URL ?? "";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts") } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
    globalSetup: ["tests/integration/global-setup.ts"],
    env: {
      DATABASE_URL: url,
      TELEGRAM_BOT_TOKEN: "123456:TEST_TOKEN_NOT_REAL",
      DEMO_MODE: "false",
      VKUSVILL_MCP_URL: "http://127.0.0.1:54399/mcp",
      VKUSVILL_MCP_TOKEN: "",
    },
  },
});
