# Деплой: Supabase + Vercel + BotFather

Порядок: база → бот → приложение → вебхук → проверка. Ни один шаг не выполнялся автоматически при разработке: проекты Supabase и Vercel и бот создаёт владелец.

## 1. Supabase (PostgreSQL + Storage)

1. Создайте проект. Регион выбирайте с учётом требований к персональным данным (см. ARCHITECTURE.md, раздел 8).
2. Project Settings → Database → Connection string → **Session pooler** (порт **5432**). Это `DATABASE_URL`. Transaction pooler (6543) не подходит: параллельные запросы через него зависают (проверено). Пул в приложении маленький: `DB_POOL_MAX=3`.
3. Примените схему и справочники. Два способа:
   - с локальной машины: `DATABASE_URL=... npm run db:migrate && npm run db:seed` (без `--demo-prices`: на продакшене демо-цены не нужны);
   - с сервера, если прямого доступа к базе нет: задайте `SETUP_SECRET`, задеплойте и выполните
     `curl -X POST -H "Authorization: Bearer $SETUP_SECRET" https://<адрес>/api/setup`. Демо-цены загрузятся, только если включён `DEMO_MODE`. После настройки `SETUP_SECRET` можно удалить.
4. RLS включён на всех таблицах без политик: через anon/publishable-ключ Supabase данные недоступны. Приложение ходит в базу только с сервера.
5. Фото рецептов (необязательно): Storage → New bucket `recipe-images`, **public**. Ключ `service_role` (Project Settings → API) кладите только в переменные Vercel, никогда в код.

## 2. Бот (BotFather)

1. `/newbot` → имя и username → токен (`TELEGRAM_BOT_TOKEN`).
2. `/newapp` (или Bot Settings → Configure Mini App) → URL приложения после деплоя на Vercel. Короткое имя приложения понадобится для ссылок `t.me/<bot>/<app>`.
3. Для Stars ничего подключать не нужно: валюта `XTR`, `provider_token` пустой. Команда `/paysupport` уже реализована (Telegram требует её для платежей).
4. Узнайте свой числовой Telegram id (например, через @userinfobot) → `ADMIN_TELEGRAM_IDS`.

## 3. Vercel

1. Import Git Repository → Root Directory: `foodroll`. Framework определится как Next.js.
2. Environment Variables (Production):

   | Переменная | Значение |
   |---|---|
   | `DATABASE_URL` | строка пулера Supabase |
   | `TELEGRAM_BOT_TOKEN` | токен BotFather |
   | `TELEGRAM_BOT_USERNAME` | не обязательно: берётся из `getMe` |
   | `TELEGRAM_WEBHOOK_SECRET` | не обязательно: по умолчанию выводится из токена (HMAC) |
   | `APP_URL` | не обязательно на Vercel: берётся адрес продакшена |
   | `CRON_SECRET` | `openssl rand -hex 32` |
   | `ADMIN_TELEGRAM_IDS` | ваш id |
   | `DEMO_MODE` | не задавайте (или `false`) |
| `NOTIFY_SCHEDULE` | `daily` (Hobby) или `hourly` |
| `SETUP_SECRET` | `openssl rand -hex 32`; для первичной настройки базы через `POST /api/setup`, потом можно удалить |
   | `OPENAI_API_KEY`, `AI_MONTHLY_BUDGET_USD` | по желанию |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | по желанию, для фото |
   | `VKUSVILL_MCP_URL`, `VKUSVILL_MCP_TOKEN` | после получения доступа от ВкусВилла |

3. Deploy.
4. **Cron.** `vercel.json` вызывает `/api/cron/notify` раз в сутки в 14:00 UTC (17:00 МСК): на тарифе Hobby чаще нельзя. Поэтому `NOTIFY_SCHEDULE=daily`, и выбор времени в профиле скрыт. На тарифе Pro (или с внешним планировщиком) поставьте расписание `0 * * * *` и `NOTIFY_SCHEDULE=hourly`: тогда пользователь сам выбирает час.

## 4. Вебхук и команды

Проще всего: `curl -X POST -H "Authorization: Bearer $SETUP_SECRET" https://<адрес>/api/setup` — при заданном `TELEGRAM_BOT_TOKEN` эндпоинт сам вызовет `setWebhook`, `setMyCommands` и `setChatMenuButton` (только на продакшене). Либо скриптом с локальной машины:

```bash
TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... APP_URL=https://<проект>.vercel.app npm run bot:webhook
```

Скрипт вызывает `setWebhook` (с `secret_token`, обновления `message`, `pre_checkout_query`, `my_chat_member`), `setMyCommands` и `setChatMenuButton`.

## 5. Проверка после деплоя

1. `GET /api/health` → `{"ok":true}`.
2. Откройте бота → `/start` → кнопка «Открыть». Пройдите онбординг.
3. Откройте `/admin` из профиля (видно только администраторам).
   - «Флаги»: включите нужное. `payments` — только когда готовы принимать Stars; до этого лимиты Free не действуют.
   - «Цены»: загрузите реальные цены CSV с источником и датой. Без цен приложение честно пишет «нет данных о ценах».
   - «Рецепты»: все сидовые рецепты опубликованы, но `verified_at` пуст; импорт создаёт только черновики.
   - «Магазины» → «Проверить» у ВкусВилла после получения доступа. Корзина появится у пользователей только при статусе `verified` и флаге `store_vkusvill`.
4. Тестовая оплата: в профиле PRO купите самый дешёвый тариф и сделайте возврат из админки («Платежи» → «Возврат»).

## Свой хостинг (например, в РФ)

```bash
NEXT_OUTPUT=standalone npm run build
node .next/standalone/server.js   # статику .next/static и public скопируйте рядом
```

Cron в этом случае — системный (`curl -H "Authorization: Bearer $CRON_SECRET" https://.../api/cron/notify` раз в час).
