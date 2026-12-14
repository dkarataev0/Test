# FoodRoll

Telegram Mini App для домашней готовки: «что приготовить сегодня», рецепты с пересчётом порций и стоимостью, холодильник, меню на 1–30 дней, общий список покупок, передача списка в магазин, семейный режим, PRO за Telegram Stars.

- Стек: Next.js 16 (App Router) · TypeScript strict · Tailwind 4 · PostgreSQL (Supabase) · Telegram Bot API и Stars · Zod · Vitest · Playwright.
- Архитектура и решения: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Деплой (Supabase, Vercel, BotFather): [docs/DEPLOY.md](docs/DEPLOY.md).
- Что готово и что требует внешних доступов: [docs/STATUS.md](docs/STATUS.md).

## Быстрый старт (локально, демо-режим)

Нужны Node.js 22+ и PostgreSQL 15+ (подойдёт локальный или бесплатный проект Supabase).

```bash
cp .env.example .env.local          # укажите DATABASE_URL, DEMO_MODE=true
npm install
export DATABASE_URL=postgres://...  # tsx-скрипты не читают .env.local
npm run db:migrate
npm run db:seed -- --demo-prices    # без флага цены не загружаются
npm run dev                         # http://localhost:3000
```

В демо-режиме вход выполняется без Telegram под тестовым пользователем, сверху висит плашка «Демо-режим». На продакшене (`VERCEL_ENV=production`) демо-режим не запускается. Демо-цены помечены в базе (`is_demo`) и в интерфейсе как «не реальные».

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` / `build` / `start` | разработка / сборка / запуск |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (конфиг Next.js) |
| `npm test` | юнит-тесты домена (единицы, деньги, стоимость, поиск, рекомендации, initData) |
| `npm run test:integration` | тесты на реальном Postgres; база из `TEST_DATABASE_URL` **пересоздаётся**, в имени должно быть `test` |
| `npm run test:e2e` | Playwright в демо-режиме; нужен `DATABASE_URL` с миграциями и сидом. Если версия браузеров Playwright не совпадает с установленной, задайте `PW_CHROMIUM_PATH` |
| `npm run db:migrate` | применяет `db/migrations/*.sql` (повторный запуск безопасен) |
| `npm run db:seed` | справочники, рецепты, магазины, тарифы, флаги; `-- --demo-prices` — демо-цены |
| `npm run bot:webhook` | регистрирует вебхук, команды и кнопку меню бота |

## Структура

```
db/migrations      SQL-схема (RLS включён на всех таблицах, доступ только с сервера)
db/seed            ингредиенты с КБЖУ, рецепты, демо-цены
scripts            migrate, seed, set-webhook
src/domain         чистая логика без I/O: единицы, деньги (копейки, BigInt), стоимость, КБЖУ, поиск, рекомендации, меню, список
src/server         БД, авторизация initData, репозитории, магазины, Telegram, ИИ
src/app/api        HTTP API (каждый запрос проверяет initData на сервере)
src/app/(app)      экраны Mini App
src/app/admin      админка
src/app/list       публичный просмотр списка по секретной ссылке
tests              unit / integration / e2e
```

## Принципы, которые соблюдает код

- Секреты только на сервере; клиент присылает `initData`, сервер проверяет подпись и срок.
- Деньги — целые копейки; пропорции считаются через BigInt. Цены не выдумываются: нет цены — нет суммы.
- Магазин без подтверждённой интеграции работает только как «список + переход на сайт». Переход в магазин не считается заказом. FoodRoll не оформляет и не оплачивает заказы.
- Продукты списываются из холодильника только после подтверждения пользователем; распознанное ИИ всегда проходит проверку.
- Регулярные уведомления выключены по умолчанию.
