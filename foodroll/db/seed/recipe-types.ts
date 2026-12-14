/** Общие типы и константы для файлов каталога рецептов. */
export type U = "g" | "kg" | "ml" | "l" | "pcs" | "tsp" | "tbsp" | "cup" | "pinch" | "to_taste";
export type Ing = [name: string, amount: number | null, unit: U, opts?: { opt?: boolean; note?: string; group?: string }];
export type Step = string | [string, { min?: number; temp?: number }];

export interface RecipeSeed {
  slug: string;
  title: string;
  category: "breakfast" | "lunch" | "dinner" | "salads" | "soups" | "snacks" | "desserts" | "baking" | "drinks" | "sides" | "sauces" | "kids";
  description: string;
  cuisine: string;
  difficulty: 1 | 2 | 3;
  active: number;
  total: number;
  servings: number;
  equipment: ("stove" | "oven" | "microwave" | "multicooker" | "airfryer" | "grill" | "blender")[];
  tags: string[];
  ing: Ing[];
  steps: Step[];
  tips?: string;
  storage?: string;
  serving?: string;
}

export const SALT: Ing = ["Соль", null, "to_taste"];
export const PEPPER: Ing = ["Перец чёрный молотый", null, "to_taste"];
