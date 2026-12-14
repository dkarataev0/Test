/**
 * Рекомендации «Что приготовить?».
 * 1) Жёсткие фильтры: аллергены, диеты, нелюбимые продукты, отсутствующая техника, явный дизлайк.
 * 2) Взвешенная оценка: любимые категории, время, бюджет, совпадение с холодильником,
 *    свежесть (не повторять недавнее), причины прошлых отказов.
 * 3) Взвешенный случайный выбор (не «первый по рейтингу»), без повтора последнего показанного.
 */
export type RejectReason = "expensive" | "too_long" | "dislike" | "no_ingredients" | "recently_cooked" | "want_other";

export const REJECT_REASONS: readonly { code: RejectReason; title: string }[] = [
  { code: "expensive", title: "Дорого" },
  { code: "too_long", title: "Долго готовить" },
  { code: "dislike", title: "Не люблю" },
  { code: "no_ingredients", title: "Нет продуктов" },
  { code: "recently_cooked", title: "Недавно готовил" },
  { code: "want_other", title: "Хочу что-то другое" },
];

export interface Candidate {
  id: number;
  category: string;
  totalMinutes: number;
  activeMinutes: number;
  difficulty: number;
  allergens: readonly string[];
  ingredientIds: readonly number[];      // обязательные (без опциональных и базовых)
  equipment: readonly string[];
  isVegetarian: boolean;
  isVegan: boolean;
  containsPork: boolean;
  costPerPortion: number | null;         // копейки
  tags: readonly string[];
}

export interface UserContext {
  allergens: readonly string[];
  diets: readonly string[];               // vegetarian | vegan | no_pork
  dislikedIngredients: readonly number[];
  equipment: readonly string[] | null;    // null — пользователь не указал, не фильтруем
  favoriteCategories: readonly string[];
  maxCookMinutes: number | null;
  budgetPerPortion: number | null;
  modes: readonly string[];               // economy | lazy | sport ...
  pantryIngredientIds: ReadonlySet<number>;
  favorites: ReadonlySet<number>;
  /** дней назад, когда блюдо готовили / показывали */
  cookedDaysAgo: ReadonlyMap<number, number>;
  shownRecently: readonly number[];       // последние показанные, от новых к старым
  dislikedRecipes: ReadonlySet<number>;
  recentRejections: readonly { recipeId: number; reason: RejectReason; category: string }[];
}

export interface Filters { category?: string; maxMinutes?: number; onlyFromPantry?: boolean }

export function passesHardFilters(c: Candidate, u: UserContext): boolean {
  if (c.allergens.some((a) => u.allergens.includes(a))) return false;
  if (u.diets.includes("vegan") && !c.isVegan) return false;
  if (u.diets.includes("vegetarian") && !c.isVegetarian) return false;
  if (u.diets.includes("no_pork") && c.containsPork) return false;
  if (c.ingredientIds.some((i) => u.dislikedIngredients.includes(i))) return false;
  if (u.equipment && c.equipment.some((e) => !u.equipment!.includes(e))) return false;
  if (u.dislikedRecipes.has(c.id)) return false;
  return true;
}

export function pantryMatch(c: Candidate, pantry: ReadonlySet<number>): number {
  if (c.ingredientIds.length === 0) return 1;
  return c.ingredientIds.filter((i) => pantry.has(i)).length / c.ingredientIds.length;
}

export interface Scored { id: number; weight: number; reasons: string[] }

export function score(c: Candidate, u: UserContext): Scored {
  let w = 1;
  const reasons: string[] = [];
  if (u.favoriteCategories.includes(c.category)) { w *= 1.6; reasons.push("любимая категория"); }
  if (u.favorites.has(c.id)) w *= 1.3;

  const maxMin = u.modes.includes("lazy") ? Math.min(u.maxCookMinutes ?? 30, 30) : u.maxCookMinutes;
  if (maxMin !== null && c.totalMinutes > maxMin) w *= c.totalMinutes > maxMin * 1.5 ? 0.15 : 0.5;
  if (u.modes.includes("lazy")) w *= c.difficulty === 1 ? 1.4 : 0.6;

  const budget = u.modes.includes("economy") || u.modes.includes("anticrisis")
    ? Math.min(u.budgetPerPortion ?? 15000, 15000) : u.budgetPerPortion;
  if (budget !== null && c.costPerPortion !== null && c.costPerPortion > budget) w *= c.costPerPortion > budget * 1.5 ? 0.15 : 0.5;
  if (u.modes.includes("sport") && c.tags.includes("белковое")) w *= 1.5;

  const match = pantryMatch(c, u.pantryIngredientIds);
  if (u.pantryIngredientIds.size > 0) { w *= 0.6 + match; if (match >= 0.7) reasons.push("почти всё есть дома"); }

  const days = u.cookedDaysAgo.get(c.id);
  if (days !== undefined) w *= days < 3 ? 0.05 : days < 7 ? 0.3 : days < 14 ? 0.7 : 1;

  const shownIdx = u.shownRecently.indexOf(c.id);
  if (shownIdx >= 0) w *= Math.min(1, 0.1 + shownIdx * 0.15);

  for (const r of u.recentRejections) {
    if (r.reason === "expensive" && c.costPerPortion !== null) w *= 0.85;
    if (r.reason === "too_long" && c.totalMinutes > 40) w *= 0.6;
    if (r.reason === "no_ingredients") w *= 0.7 + match * 0.6;
    if (r.reason === "recently_cooked" && r.recipeId === c.id) w *= 0.05;
    if (r.reason === "want_other" && r.category === c.category && r.recipeId !== c.id) w *= 0.6;
  }
  return { id: c.id, weight: Math.max(w, 0.0001), reasons };
}

/** Детерминированный ГПСЧ для тестов и воспроизводимости. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function weightedPick<T extends { weight: number }>(items: readonly T[], rnd: () => number): T | null {
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (items.length === 0 || total <= 0) return null;
  let r = rnd() * total;
  for (const i of items) { r -= i.weight; if (r <= 0) return i; }
  return items[items.length - 1]!;
}

export function recommend(candidates: readonly Candidate[], u: UserContext, f: Filters = {}, rnd: () => number = Math.random): Scored | null {
  const last = u.shownRecently[0];
  const pool = candidates
    .filter((c) => passesHardFilters(c, u))
    .filter((c) => !f.category || c.category === f.category)
    .filter((c) => !f.maxMinutes || c.totalMinutes <= f.maxMinutes)
    .filter((c) => !f.onlyFromPantry || pantryMatch(c, u.pantryIngredientIds) >= 0.999)
    .filter((c) => c.id !== last || candidates.length === 1)
    .map((c) => score(c, u));
  return weightedPick(pool, rnd);
}
