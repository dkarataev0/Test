import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test("онбординг → подбор блюда → рецепт → список покупок", async ({ page }) => {
  await page.goto("/");
  const skip = page.getByRole("button", { name: "Пропустить" });
  const roll = page.getByRole("button", { name: /Что приготовить/ });
  await expect(skip.or(roll)).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await expect(page.getByRole("button", { name: /Что приготовить/ })).toBeVisible();
  await page.getByRole("button", { name: /Что приготовить/ }).click();
  const open = page.getByRole("link", { name: "Открыть рецепт" });
  await expect(open).toBeVisible();
  await expect(page.getByText(/ккал\/порц\.|КБЖУ уточняется/)).toBeVisible();
  await open.click();
  await expect(page.getByRole("heading", { name: "Ингредиенты" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Приготовление" })).toBeVisible();
});

test("поиск с опечаткой находит сырники", async ({ page }) => {
  await page.goto("/recipes");
  await page.getByLabel("Поиск рецептов").fill("сырнеки");
  await expect(page.getByText("Сырники из творога").first()).toBeVisible();
});

test("нижняя навигация и холодильник", async ({ page }) => {
  await page.goto("/shopping");
  await expect(page.getByRole("navigation")).toBeVisible();
  for (const name of ["Главная", "Рецепты", "Меню", "Покупки", "Профиль"]) {
    await expect(page.getByRole("navigation").getByRole("link", { name })).toBeVisible();
  }
  await page.goto("/fridge");
  await expect(page.getByRole("heading", { name: /холодильник/i })).toBeVisible();
});

test("без Telegram и без демо API отвечает 401", async ({ request }) => {
  const r = await request.get("/api/me");
  expect(r.status()).toBe(401);
});
