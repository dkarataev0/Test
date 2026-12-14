export const CATEGORIES = [
  { code: "breakfast", title: "Завтрак" },
  { code: "lunch", title: "Обед" },
  { code: "dinner", title: "Ужин" },
  { code: "salads", title: "Салаты" },
  { code: "soups", title: "Супы" },
  { code: "snacks", title: "Закуски" },
  { code: "desserts", title: "Десерты" },
  { code: "baking", title: "Выпечка" },
  { code: "drinks", title: "Напитки" },
  { code: "sides", title: "Гарниры" },
  { code: "sauces", title: "Соусы" },
  { code: "kids", title: "Блюда для детей" },
] as const;
export type CategoryCode = (typeof CATEGORIES)[number]["code"];
export const categoryTitle = (code: string): string => CATEGORIES.find((c) => c.code === code)?.title ?? code;

export const ALLERGENS = [
  { code: "gluten", title: "Глютен" },
  { code: "milk", title: "Молоко и лактоза" },
  { code: "eggs", title: "Яйца" },
  { code: "nuts", title: "Орехи" },
  { code: "peanuts", title: "Арахис" },
  { code: "soy", title: "Соя" },
  { code: "fish", title: "Рыба" },
  { code: "shellfish", title: "Морепродукты" },
  { code: "sesame", title: "Кунжут" },
  { code: "celery", title: "Сельдерей" },
  { code: "mustard", title: "Горчица" },
  { code: "honey", title: "Мёд" },
] as const;

export const EQUIPMENT = [
  { code: "stove", title: "Плита" },
  { code: "oven", title: "Духовка" },
  { code: "microwave", title: "Микроволновка" },
  { code: "multicooker", title: "Мультиварка" },
  { code: "airfryer", title: "Аэрогриль" },
  { code: "grill", title: "Гриль" },
  { code: "blender", title: "Блендер" },
] as const;

export const DIETS = [
  { code: "vegetarian", title: "Вегетарианство" },
  { code: "vegan", title: "Веганство" },
  { code: "no_pork", title: "Без свинины" },
] as const;

export const MODES = [
  { code: "economy", title: "Экономный", hint: "до 150 ₽ за порцию" },
  { code: "lazy", title: "Ленивый", hint: "до 30 минут, просто" },
  { code: "romantic", title: "Романтический ужин", hint: "на двоих" },
  { code: "guests", title: "Гости", hint: "закуски и горячее" },
  { code: "sport", title: "Спорт", hint: "больше белка" },
  { code: "batch", title: "Заготовки", hint: "на несколько дней" },
  { code: "leftovers", title: "Из остатков", hint: "что есть дома" },
  { code: "anticrisis", title: "Антикризисный", hint: "минимум затрат" },
] as const;
