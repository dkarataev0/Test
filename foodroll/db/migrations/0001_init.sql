-- FoodRoll: базовая схема.
-- Деньги: integer/bigint в копейках (*_kopecks). Время: timestamptz (UTC).
-- Доступ к данным идёт только с сервера привилегированной ролью; RLS включён
-- без политик для anon/authenticated (deny by default) — см. конец файла.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- ───────────── Пользователи ─────────────
create table users (
  id               bigserial primary key,
  telegram_id      bigint not null unique,
  first_name       text not null default '',
  last_name        text,
  username         text,
  language_code    text,
  photo_url        text,
  is_premium_tg    boolean not null default false,
  is_blocked       boolean not null default false,
  onboarded_at     timestamptz,
  last_seen_at     timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  deleted_at       timestamptz
);

create table user_preferences (
  user_id               bigint primary key references users(id) on delete cascade,
  city                  text,
  people_count          smallint not null default 2 check (people_count between 1 and 20),
  favorite_categories   text[] not null default '{}',
  disliked_ingredients  bigint[] not null default '{}',
  allergens             text[] not null default '{}',          -- коды из allergens.code
  diets                 text[] not null default '{}',          -- vegetarian, vegan, no_pork, halal-like ограничения задаются кодами
  budget_per_portion_kopecks integer check (budget_per_portion_kopecks is null or budget_per_portion_kopecks > 0),
  max_cook_minutes      smallint check (max_cook_minutes is null or max_cook_minutes > 0),
  equipment             text[] not null default '{}',          -- коды cooking_equipment.code
  preferred_stores      text[] not null default '{}',          -- коды stores.code
  updated_at            timestamptz not null default now()
);

create table user_settings (
  user_id               bigint primary key references users(id) on delete cascade,
  theme                 text not null default 'system' check (theme in ('light','dark','system')),
  timezone              text not null default 'Europe/Moscow',
  haptics               boolean not null default true,
  sound                 boolean not null default true,
  modes                 text[] not null default '{}',          -- economy, lazy, sport ...
  notify_daily_idea     boolean not null default false,        -- уведомления только opt-in
  notify_daily_time     time,
  notify_shopping       boolean not null default false,
  notify_family         boolean not null default false,
  bot_can_write         boolean not null default false,        -- пользователь разрешил боту писать (requestWriteAccess)
  updated_at            timestamptz not null default now()
);

create table admin_roles (
  user_id     bigint primary key references users(id) on delete cascade,
  role        text not null check (role in ('owner','admin','editor','support')),
  granted_by  bigint references users(id),
  created_at  timestamptz not null default now()
);

-- ───────────── Семья ─────────────
create table households (
  id          bigserial primary key,
  name        text not null default 'Семья',
  owner_id    bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table household_members (
  household_id bigint not null references households(id) on delete cascade,
  user_id      bigint not null references users(id) on delete cascade,
  role         text not null default 'member' check (role in ('owner','member','child')),
  share_preferences boolean not null default false,   -- приватность: делиться ли предпочтениями
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create unique index household_members_one_per_user on household_members(user_id);

create table household_invites (
  id           bigserial primary key,
  household_id bigint not null references households(id) on delete cascade,
  token        text not null unique,
  created_by   bigint not null references users(id) on delete cascade,
  expires_at   timestamptz not null,
  used_by      bigint references users(id),
  used_at      timestamptz,
  created_at   timestamptz not null default now()
);

-- ───────────── Справочники ─────────────
create table recipe_categories (
  code        text primary key,
  title       text not null,
  sort_order  smallint not null default 0
);

create table allergens (
  code   text primary key,
  title  text not null
);

create table cooking_equipment (
  code   text primary key,
  title  text not null
);

create table ingredients (
  id                 bigserial primary key,
  name               text not null unique,
  name_plural        text,
  shop_category      text not null default 'other',   -- раздел списка покупок
  base_unit          text not null check (base_unit in ('g','ml','pcs')),
  grams_per_piece    numeric(10,2),                     -- подтверждённый коэффициент pcs→g
  grams_per_ml       numeric(10,4),                     -- плотность ml→g
  is_pantry_staple   boolean not null default false,    -- соль, перец, вода
  is_vegetarian      boolean not null default true,
  is_vegan           boolean not null default true,
  contains_pork      boolean not null default false,
  shelf_life_days    smallint,
  created_at         timestamptz not null default now()
);
create index ingredients_name_trgm on ingredients using gin (name gin_trgm_ops);

create table ingredient_aliases (
  id            bigserial primary key,
  ingredient_id bigint not null references ingredients(id) on delete cascade,
  alias         text not null,
  unique (alias)
);
create index ingredient_aliases_trgm on ingredient_aliases using gin (alias gin_trgm_ops);

create table ingredient_allergens (
  ingredient_id bigint not null references ingredients(id) on delete cascade,
  allergen_code text not null references allergens(code),
  primary key (ingredient_id, allergen_code)
);

-- КБЖУ на 100 г съедобной части. source обязателен: откуда взяты значения.
create table nutrition_facts (
  ingredient_id bigint primary key references ingredients(id) on delete cascade,
  kcal          numeric(7,2) not null check (kcal >= 0),
  protein_g     numeric(6,2) not null check (protein_g >= 0),
  fat_g         numeric(6,2) not null check (fat_g >= 0),
  carbs_g       numeric(6,2) not null check (carbs_g >= 0),
  source        text not null,
  updated_at    timestamptz not null default now()
);

create table search_synonyms (
  id       bigserial primary key,
  term     text not null,
  synonym  text not null,
  unique (term, synonym)
);

-- ───────────── Рецепты ─────────────
create table recipes (
  id                bigserial primary key,
  slug              text not null unique,
  title             text not null,
  description       text not null default '',
  category_code     text not null references recipe_categories(code),
  cuisine           text,
  difficulty        smallint not null check (difficulty between 1 and 3),
  active_minutes    smallint not null check (active_minutes >= 0),
  total_minutes     smallint not null check (total_minutes >= active_minutes),
  base_servings     smallint not null check (base_servings between 1 and 50),
  tags              text[] not null default '{}',     -- быстро, дёшево, для детей, ...
  tips              text,
  storage_notes     text,
  serving_notes     text,
  source            text not null,                    -- откуда рецепт; 'ai' для сгенерированных
  is_ai_generated   boolean not null default false,
  status            text not null default 'draft' check (status in ('draft','review','published','archived')),
  verified_by       bigint references users(id),
  verified_at       timestamptz,
  search_text       text not null default '',         -- нормализованный текст для поиска
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (not is_ai_generated or source = 'ai')
);
create index recipes_status_category on recipes(status, category_code);
create index recipes_search_trgm on recipes using gin (search_text gin_trgm_ops);
create index recipes_tags on recipes using gin (tags);

create table recipe_ingredients (
  id             bigserial primary key,
  recipe_id      bigint not null references recipes(id) on delete cascade,
  ingredient_id  bigint not null references ingredients(id),
  amount         numeric(10,2),                        -- null = «по вкусу»
  unit           text not null check (unit in ('g','kg','ml','l','pcs','tsp','tbsp','cup','pinch','to_taste')),
  note           text,
  is_optional    boolean not null default false,
  group_title    text,                                 -- «Для соуса»
  sort_order     smallint not null default 0
);
create index recipe_ingredients_recipe on recipe_ingredients(recipe_id);
create index recipe_ingredients_ingredient on recipe_ingredients(ingredient_id);

create table recipe_steps (
  id              bigserial primary key,
  recipe_id       bigint not null references recipes(id) on delete cascade,
  position        smallint not null,
  text            text not null,
  timer_seconds   integer check (timer_seconds is null or timer_seconds > 0),
  temperature_c   smallint,
  image_path      text,
  unique (recipe_id, position)
);

create table recipe_images (
  id           bigserial primary key,
  recipe_id    bigint not null references recipes(id) on delete cascade,
  storage_path text not null,
  is_cover     boolean not null default false,
  license      text not null,                          -- лицензия / автор фото
  width        integer,
  height       integer,
  created_at   timestamptz not null default now()
);

-- Денормализация для быстрого фильтра; пересчитывается из ingredient_allergens.
create table recipe_allergens (
  recipe_id     bigint not null references recipes(id) on delete cascade,
  allergen_code text not null references allergens(code),
  primary key (recipe_id, allergen_code)
);

create table recipe_equipment (
  recipe_id      bigint not null references recipes(id) on delete cascade,
  equipment_code text not null references cooking_equipment(code),
  primary key (recipe_id, equipment_code)
);

create table household_votes (
  id           bigserial primary key,
  household_id bigint not null references households(id) on delete cascade,
  user_id      bigint not null references users(id) on delete cascade,
  vote_date    date not null,
  recipe_id    bigint not null references recipes(id) on delete cascade,
  value        smallint not null check (value in (-1, 1)),
  created_at   timestamptz not null default now(),
  unique (household_id, user_id, vote_date, recipe_id)
);

-- ───────────── Персонализация ─────────────
create table favorites (
  user_id    bigint not null references users(id) on delete cascade,
  recipe_id  bigint not null references recipes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

create table recipe_history (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  recipe_id   bigint not null references recipes(id) on delete cascade,
  event       text not null check (event in ('shown','opened','cooked','skipped')),
  created_at  timestamptz not null default now()
);
create index recipe_history_user_time on recipe_history(user_id, created_at desc);

create table recipe_feedback (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  recipe_id   bigint not null references recipes(id) on delete cascade,
  kind        text not null check (kind in ('like','dislike','reject')),
  reason      text check (reason in ('expensive','too_long','dislike','no_ingredients','recently_cooked','want_other')),
  rating      smallint check (rating between 1 and 5),
  created_at  timestamptz not null default now()
);
create index recipe_feedback_user on recipe_feedback(user_id, created_at desc);

create table cooking_sessions (
  id            bigserial primary key,
  user_id       bigint not null references users(id) on delete cascade,
  recipe_id     bigint not null references recipes(id) on delete cascade,
  servings      smallint not null,
  current_step  smallint not null default 0,
  timers        jsonb not null default '[]',
  status        text not null default 'active' check (status in ('active','finished','abandoned')),
  started_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create unique index cooking_sessions_one_active on cooking_sessions(user_id) where status = 'active';

-- ───────────── Холодильник ─────────────
create table pantry_items (
  id             bigserial primary key,
  owner_user_id  bigint references users(id) on delete cascade,
  household_id   bigint references households(id) on delete cascade,
  ingredient_id  bigint not null references ingredients(id),
  status         text not null default 'have' check (status in ('have','low','none','unknown')),
  quantity       numeric(10,2),                        -- в base_unit ингредиента; null = неизвестно
  expires_on     date,
  updated_at     timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);
create unique index pantry_items_user_ing on pantry_items(owner_user_id, ingredient_id) where owner_user_id is not null;
create unique index pantry_items_household_ing on pantry_items(household_id, ingredient_id) where household_id is not null;

create table pantry_transactions (
  id             bigserial primary key,
  pantry_item_id bigint not null references pantry_items(id) on delete cascade,
  user_id        bigint not null references users(id) on delete cascade,
  delta          numeric(10,2),
  new_status     text,
  reason         text not null check (reason in ('manual','cooked','purchase','correction','ai_confirmed')),
  recipe_id      bigint references recipes(id) on delete set null,
  created_at     timestamptz not null default now()
);

-- Результаты распознавания (ИИ, чек, штрихкод) — ждут подтверждения пользователя.
create table pantry_suggestions (
  id             bigserial primary key,
  user_id        bigint not null references users(id) on delete cascade,
  source         text not null check (source in ('text','voice','photo','receipt','barcode','order')),
  raw_name       text not null,
  ingredient_id  bigint references ingredients(id),
  quantity       numeric(10,2),
  unit           text,
  confidence     numeric(4,3),
  status         text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at     timestamptz not null default now()
);

-- ───────────── Меню и покупки ─────────────
create table meal_plans (
  id             bigserial primary key,
  owner_user_id  bigint references users(id) on delete cascade,
  household_id   bigint references households(id) on delete cascade,
  title          text not null,
  starts_on      date not null,
  days           smallint not null check (days between 1 and 31),
  people_count   smallint not null check (people_count between 1 and 20),
  settings       jsonb not null default '{}',
  created_at     timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);

create table meal_plan_items (
  id            bigserial primary key,
  meal_plan_id  bigint not null references meal_plans(id) on delete cascade,
  day_index     smallint not null,
  meal          text not null check (meal in ('breakfast','lunch','dinner','snack')),
  recipe_id     bigint not null references recipes(id),
  servings      smallint not null,
  is_leftover   boolean not null default false,       -- блюдо приготовлено заранее
  unique (meal_plan_id, day_index, meal)
);

create table shopping_lists (
  id             bigserial primary key,
  owner_user_id  bigint references users(id) on delete cascade,
  household_id   bigint references households(id) on delete cascade,
  title          text not null default 'Список покупок',
  meal_plan_id   bigint references meal_plans(id) on delete set null,
  share_token    text unique,
  archived_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((owner_user_id is null) <> (household_id is null))
);

create table shopping_list_items (
  id             bigserial primary key,
  list_id        bigint not null references shopping_lists(id) on delete cascade,
  ingredient_id  bigint references ingredients(id),
  custom_name    text,
  amount         numeric(10,2),
  unit           text,
  shop_category  text not null default 'other',
  is_checked     boolean not null default false,
  source_recipe_ids bigint[] not null default '{}',
  from_plan      boolean not null default false,     -- строка пересобирается при изменении меню
  added_by       bigint references users(id) on delete set null,
  sort_order     integer not null default 0,
  version        integer not null default 1,           -- оптимистичная блокировка при совместном редактировании
  updated_at     timestamptz not null default now(),
  check (ingredient_id is not null or custom_name is not null)
);
create index shopping_list_items_list on shopping_list_items(list_id);

-- ───────────── Магазины и цены ─────────────
create table stores (
  code          text primary key,
  title         text not null,
  website_url   text not null,
  priority      smallint not null default 100,
  is_enabled    boolean not null default true
);

create table store_integrations (
  store_code      text primary key references stores(code) on delete cascade,
  adapter         text not null,                     -- vkusvill_mcp, link_out ...
  status          text not null default 'not_configured'
                  check (status in ('not_configured','configured','verified','failing','disabled')),
  capabilities    text[] not null default '{}',      -- product_search, prices, availability, cart_link, cart_api, checkout
  last_checked_at timestamptz,
  last_error      text,
  notes           text,
  updated_at      timestamptz not null default now()
);

create table store_products (
  id             bigserial primary key,
  store_code     text not null references stores(code) on delete cascade,
  external_id    text not null,
  title          text not null,
  package_amount numeric(10,2),
  package_unit   text check (package_unit in ('g','ml','pcs')),
  url            text,
  image_url      text,
  updated_at     timestamptz not null default now(),
  unique (store_code, external_id)
);

create table product_ingredient_matches (
  store_product_id bigint not null references store_products(id) on delete cascade,
  ingredient_id    bigint not null references ingredients(id) on delete cascade,
  confidence       numeric(4,3) not null,
  confirmed_by     bigint references users(id),
  primary key (store_product_id, ingredient_id)
);

create table product_prices (
  id               bigserial primary key,
  store_product_id bigint not null references store_products(id) on delete cascade,
  price_kopecks    integer not null check (price_kopecks > 0),
  region           text,
  observed_at      timestamptz not null,
  source           text not null
);
create index product_prices_latest on product_prices(store_product_id, observed_at desc);

-- Справочная цена за упаковку, если цены магазина недоступны. Всегда с источником и датой.
create table regional_price_estimates (
  id               bigserial primary key,
  ingredient_id    bigint not null references ingredients(id) on delete cascade,
  region           text not null default 'RU',
  package_amount   numeric(10,2) not null check (package_amount > 0),
  package_unit     text not null check (package_unit in ('g','ml','pcs')),
  price_kopecks    integer not null check (price_kopecks > 0),
  source           text not null,
  is_demo          boolean not null default false,
  observed_on      date not null,
  unique (ingredient_id, region, package_amount, package_unit, source)
);

create table carts (
  id              bigserial primary key,
  user_id         bigint not null references users(id) on delete cascade,
  store_code      text not null references stores(code),
  shopping_list_id bigint references shopping_lists(id) on delete set null,
  status          text not null default 'draft' check (status in ('draft','link_created','handed_off','failed')),
  external_url    text,
  total_kopecks   bigint,
  is_complete     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table cart_items (
  id               bigserial primary key,
  cart_id          bigint not null references carts(id) on delete cascade,
  ingredient_id    bigint references ingredients(id),
  store_product_id bigint references store_products(id),
  quantity         integer not null check (quantity > 0),
  price_kopecks    integer,
  status           text not null default 'matched' check (status in ('matched','needs_choice','not_found','excluded'))
);

-- Переходы в магазины: клик ≠ заказ.
create table store_events (
  id          bigserial primary key,
  user_id     bigint references users(id) on delete set null,
  store_code  text not null references stores(code),
  kind        text not null check (kind in ('link_open','cart_link_created','list_copied')),
  cart_id     bigint references carts(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ───────────── Платежи ─────────────
create table tariffs (
  code            text primary key,
  title           text not null,
  stars           integer not null check (stars > 0),
  period_days     integer not null check (period_days > 0),
  is_subscription boolean not null default false,   -- только 30-дневный тариф может быть подпиской Stars
  is_active       boolean not null default true,
  sort_order      smallint not null default 0,
  updated_at      timestamptz not null default now(),
  check (not is_subscription or period_days = 30)
);

create table payments (
  id                          bigserial primary key,
  user_id                     bigint not null references users(id) on delete restrict,
  tariff_code                 text not null references tariffs(code),
  payload                     text not null unique,              -- наш идентификатор счёта
  stars                       integer not null check (stars > 0),
  status                      text not null default 'created'
                              check (status in ('created','pre_checkout_ok','paid','refunded','failed')),
  telegram_payment_charge_id  text unique,                       -- идемпотентность successful_payment
  is_recurring                boolean not null default false,
  subscription_expires_at     timestamptz,
  created_at                  timestamptz not null default now(),
  paid_at                     timestamptz,
  refunded_at                 timestamptz
);

create table subscriptions (
  id           bigserial primary key,
  user_id      bigint not null references users(id) on delete cascade,
  plan         text not null default 'pro',
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  payment_id   bigint references payments(id),
  is_auto_renew boolean not null default false,
  canceled_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index subscriptions_user_end on subscriptions(user_id, ends_at desc);

-- ───────────── Сервис ─────────────
create table notifications (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  kind        text not null,
  payload     jsonb not null default '{}',
  status      text not null default 'queued' check (status in ('queued','sent','failed','skipped')),
  send_after  timestamptz not null default now(),
  sent_at     timestamptz,
  error       text
);
create index notifications_queue on notifications(status, send_after);

create table ai_requests (
  id              bigserial primary key,
  user_id         bigint references users(id) on delete set null,
  feature         text not null,
  provider        text not null,
  model           text not null,
  input_tokens    integer not null default 0,
  output_tokens   integer not null default 0,
  cost_micro_usd  bigint not null default 0,          -- стоимость в миллионных долях доллара (целое)
  status          text not null check (status in ('ok','error','rejected','limit')),
  error           text,
  created_at      timestamptz not null default now()
);
create index ai_requests_time on ai_requests(created_at desc);

create table app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  bigint references users(id),
  updated_at  timestamptz not null default now()
);

create table feature_flags (
  key          text primary key,
  enabled      boolean not null default false,
  description  text not null default '',
  rollout_pct  smallint not null default 100 check (rollout_pct between 0 and 100),
  updated_at   timestamptz not null default now()
);

create table rate_limits (
  key           text primary key,
  window_start  timestamptz not null,
  count         integer not null
);

create table analytics_events (
  id          bigserial primary key,
  user_id     bigint references users(id) on delete set null,
  name        text not null,
  props       jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index analytics_events_name_time on analytics_events(name, created_at desc);
create index analytics_events_user_time on analytics_events(user_id, created_at desc);

create table user_reports (
  id          bigserial primary key,
  user_id     bigint references users(id) on delete set null,
  recipe_id   bigint references recipes(id) on delete cascade,
  kind        text not null check (kind in ('recipe_error','price_error','bug','other')),
  message     text not null,
  status      text not null default 'open' check (status in ('open','resolved','rejected')),
  created_at  timestamptz not null default now()
);

create table audit_logs (
  id          bigserial primary key,
  actor_id    bigint references users(id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   text,
  diff        jsonb,
  created_at  timestamptz not null default now()
);

-- ───────────── RLS: запрет по умолчанию ─────────────
-- Сервер ходит в БД ролью-владельцем (или postgres/service role) и RLS не касается его.
-- Роли anon/authenticated (Supabase PostgREST) не получают ни одной политики,
-- поэтому даже с публичным anon-ключом данные недоступны.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
