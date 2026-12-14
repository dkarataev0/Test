import { passesHardFilters, score, weightedPick, type Candidate, type UserContext } from "./recommend";

export type Meal = "breakfast" | "lunch" | "dinner";
export const MEAL_TITLES: Record<Meal, string> = { breakfast: "Завтрак", lunch: "Обед", dinner: "Ужин" };

/** Какие категории подходят для приёма пищи. */
export const MEAL_CATEGORIES: Record<Meal, readonly string[]> = {
  breakfast: ["breakfast", "baking"],
  lunch: ["soups", "lunch", "salads"],
  dinner: ["dinner", "lunch", "salads"],
};

export interface MenuOptions {
  days: number;
  meals: readonly Meal[];
  people: number;
  /** готовить ужин на 2 дня: на следующий день обед = остатки ужина */
  leftovers: boolean;
  /** допустимые повторы одного блюда за период */
  maxRepeats: number;
}

export interface MenuItem { dayIndex: number; meal: Meal; recipeId: number; servings: number; isLeftover: boolean }

export function generateMenu(candidates: readonly Candidate[], u: UserContext, opts: MenuOptions, rnd: () => number): MenuItem[] {
  const allowed = candidates.filter((c) => passesHardFilters(c, u));
  const used = new Map<number, number>();
  const items: MenuItem[] = [];
  let prevDayRecipes = new Set<number>();

  for (let d = 0; d < opts.days; d++) {
    const today = new Set<number>();
    for (const meal of opts.meals) {
      const leftover = opts.leftovers && meal === "lunch" && d > 0
        ? items.find((i) => i.dayIndex === d - 1 && i.meal === "dinner" && !i.isLeftover)
        : undefined;
      if (leftover) {
        items.push({ dayIndex: d, meal, recipeId: leftover.recipeId, servings: opts.people, isLeftover: true });
        today.add(leftover.recipeId);
        continue;
      }
      const pool = allowed
        .filter((c) => MEAL_CATEGORIES[meal].includes(c.category))
        .filter((c) => (used.get(c.id) ?? 0) < opts.maxRepeats && !today.has(c.id) && !prevDayRecipes.has(c.id))
        .map((c) => score(c, u));
      const pick = weightedPick(pool, rnd);
      if (!pick) continue; // честно оставляем пустой слот, если подходящих блюд нет
      const cookFor = opts.leftovers && meal === "dinner" && d < opts.days - 1 && opts.meals.includes("lunch") ? opts.people * 2 : opts.people;
      items.push({ dayIndex: d, meal, recipeId: pick.id, servings: cookFor, isLeftover: false });
      used.set(pick.id, (used.get(pick.id) ?? 0) + 1);
      today.add(pick.id);
    }
    prevDayRecipes = today;
  }
  return items;
}

export const PLAN_PERIODS = [
  { days: 1, title: "День" },
  { days: 3, title: "3 дня" },
  { days: 7, title: "Неделя" },
  { days: 14, title: "2 недели" },
  { days: 30, title: "Месяц" },
] as const;
