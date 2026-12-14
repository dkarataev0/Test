/** Фото рецептов: файлы лежат в public/recipes/<slug>.webp. Только свободные лицензии; атрибуция показывается под фото. */
export interface RecipePhoto { slug: string; author: string; license: string; licenseUrl: string | null; sourceUrl: string; width: number; height: number }

export const RECIPE_PHOTOS: RecipePhoto[] = [];
