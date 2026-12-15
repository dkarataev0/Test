/** Обложки рецептов: файлы лежат в public/recipes/<slug>.webp.
 *  Сейчас все обложки — иллюстрации, сгенерированные нейросетью; в интерфейсе они подписаны «иллюстрация (ИИ)». */
import { AI_ILLUSTRATION_LICENSE } from "../../src/domain/images";

export interface RecipePhoto { slug: string; author: string | null; license: string; licenseUrl: string | null; sourceUrl: string | null; width: number; height: number }

const ai = (slug: string, width: number, height: number): RecipePhoto => ({ slug, author: null, license: AI_ILLUSTRATION_LICENSE, licenseUrl: null, sourceUrl: null, width, height });

export const RECIPE_PHOTOS: RecipePhoto[] = [
  ai("borshch", 468, 351),
  ai("draniki", 361, 271),
  ai("grechka-s-molokom", 362, 272),
  ai("grenki-s-chesnokom", 472, 354),
  ai("kurica-s-kartofelem", 472, 354),
  ai("lenivye-hachapuri", 361, 271),
  ai("olivie", 472, 354),
  ai("omlet-v-duhovke", 361, 271),
  ai("ovoshchnoe-ragu", 472, 354),
  ai("ovsyanka-zapechennaya-s-bananom", 362, 272),
  ai("ovsyanoblin-s-syrom", 361, 271),
  ai("pankeyki", 362, 272),
  ai("pasta-s-kuricey-slivki", 960, 720),
  ai("risovaya-kasha-na-moloke", 362, 272),
  ai("shakshuka", 362, 272),
  ai("skrembl-so-shpinatom", 362, 272),
  ai("sladkie-grenki", 361, 271),
  ai("smuzi-klubnika-banan", 472, 354),
  ai("syrniki-v-duhovke", 361, 271),
  ai("syrniki", 468, 351),
  ai("tost-s-avokado-i-yaicom", 361, 271),
  ai("tvorog-s-yagodami", 362, 272),
  ai("tvorozhnaya-zapekanka", 472, 354),
  ai("yaica-v-vetchine", 361, 271),
  ai("yaichnica-s-bekonom", 362, 272),
  ai("omlet-s-pomidorami", 960, 720),
  ai("ovsyanka-s-yablokom", 960, 720),
];
