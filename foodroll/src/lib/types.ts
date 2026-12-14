import type { Card } from "@/components/recipe-card";

export interface RecipeDetail extends Card {
  cuisine: string | null;
  activeMinutes: number;
  servings: number;
  equipment: string[];
  source: string;
  tips: string | null;
  storageNotes: string | null;
  servingNotes: string | null;
  ingredients: { ingredientId: number; name: string; amount: number | null; unit: string; display: string; note: string | null; group: string | null; status: "have" | "partial" | "buy" | "optional" | "staple" | "unknown_unit"; pantryUncertain: boolean; isOptional: boolean }[];
  steps: { position: number; text: string; timerSeconds: number | null; temperatureC: number | null }[];
  cost: { usedCost: number; perPortion: number | null; purchaseCost: number; pricedLines: number; unpricedLines: number; isComplete: boolean; hasDemoPrices: boolean; sources: { source: string; observedOn: string; isDemo: boolean }[]; counts: { have: number; buy: number; optional: number } };
  nutrition: { perPortion: { kcal: number; protein: number; fat: number; carbs: number }; total: { kcal: number }; coverage: number; isComplete: boolean };
  isFavorite: boolean;
  allergenWarning: string[];
  coverCredit: { author: string | null; license: string; licenseUrl: string | null; sourceUrl: string | null } | null;
}

export interface ShoppingItem { id: number; ingredientId: number | null; name: string; amount: number | null; unit: string | null; shopCategory: string; isChecked: boolean; sourceRecipeIds: number[]; version: number }
export interface ShoppingList { id: number; title: string; isShared: boolean; shareToken: string | null; mealPlanId: number | null; items: ShoppingItem[]; updatedAt: string }
export interface PantryItem { id: number; ingredientId: number; name: string; status: "have" | "low" | "none" | "unknown"; quantity: number | null; baseUnit: string; shopCategory: string; expiresOn: string | null }
export interface PlanItem { id: number; dayIndex: number; meal: "breakfast" | "lunch" | "dinner"; servings: number; isLeftover: boolean; recipe: Card }
export interface Plan { id: number; title: string; startsOn: string; days: number; people: number; items: PlanItem[] }
export interface Store { code: string; title: string; websiteUrl: string; status: string; capabilities: string[]; mode: "cart_link" | "link_out"; notes: string | null }
