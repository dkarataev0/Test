/**
 * Справочник ингредиентов.
 * КБЖУ — на 100 г съедобной части, справочные значения по таблицам химического состава
 * российских пищевых продуктов (Скурихин И. М., Тутельян В. А.), округлены. Требуют сверки
 * технологом перед коммерческим запуском — поле source это фиксирует.
 */
export const NUTRITION_SOURCE = "Справочные таблицы хим. состава (Скурихин, Тутельян), округлено; требует сверки";

type Base = "g" | "ml" | "pcs";
export interface IngredientSeed {
  name: string;
  base: Base;
  cat: "vegetables" | "fruits" | "meat" | "fish" | "dairy" | "grocery" | "bakery" | "frozen" | "spices" | "drinks" | "other";
  n: [kcal: number, protein: number, fat: number, carbs: number] | null;
  gpp?: number;           // граммов в 1 шт. (средняя штука)
  gpm?: number;           // граммов в 1 мл
  staple?: boolean;       // соль, перец, вода — не считаем в стоимость и покупки
  meat?: boolean;         // не вегетарианское
  animal?: boolean;       // вегетарианское, но не веганское (молоко, яйца, мёд)
  pork?: boolean;
  allergens?: string[];
  aliases?: string[];
  shelf?: number;         // срок хранения, дней (ориентир)
}

const veg = (name: string, n: IngredientSeed["n"], o: Partial<IngredientSeed> = {}): IngredientSeed => ({ name, base: "g", cat: "vegetables", n, ...o });

export const INGREDIENTS: IngredientSeed[] = [
  // Овощи и зелень
  veg("Картофель", [77, 2, 0.4, 16.3], { gpp: 120, aliases: ["картошка"], shelf: 60 }),
  veg("Морковь", [35, 1.3, 0.1, 6.9], { gpp: 80, shelf: 30 }),
  veg("Лук репчатый", [41, 1.4, 0, 8.2], { gpp: 90, aliases: ["лук", "луковица"], shelf: 30 }),
  veg("Чеснок", [143, 6.5, 0.5, 29.9], { gpp: 5, aliases: ["зубчик чеснока"], shelf: 60 }),
  veg("Свёкла", [42, 1.5, 0.1, 8.8], { gpp: 250, aliases: ["свекла", "бурак"], shelf: 30 }),
  veg("Капуста белокочанная", [27, 1.8, 0.1, 4.7], { aliases: ["капуста"], shelf: 30 }),
  veg("Помидоры", [20, 0.6, 0.2, 4.2], { gpp: 120, aliases: ["томаты", "помидор"], shelf: 7 }),
  veg("Огурцы", [14, 0.8, 0.1, 2.5], { gpp: 100, aliases: ["огурец"], shelf: 7 }),
  veg("Перец болгарский", [26, 1.3, 0, 5.3], { gpp: 150, aliases: ["сладкий перец", "паприка свежая"], shelf: 10 }),
  veg("Кабачок", [24, 0.6, 0.3, 4.6], { gpp: 300, aliases: ["цукини"], shelf: 14 }),
  veg("Тыква", [22, 1, 0.1, 4.4], { shelf: 60 }),
  veg("Брокколи", [28, 3, 0.4, 5.2], { shelf: 7 }),
  veg("Шампиньоны", [27, 4.3, 1, 0.1], { aliases: ["грибы"], shelf: 5 }),
  veg("Укроп", [38, 2.5, 0.5, 6.3], { shelf: 5 }),
  veg("Петрушка", [47, 3.7, 0.4, 7.6], { shelf: 5 }),
  veg("Зелёный лук", [19, 1.3, 0, 4.6], { aliases: ["лук зеленый", "перо лука"], shelf: 5 }),
  veg("Салат листовой", [12, 1.5, 0.2, 2], { aliases: ["салат"], shelf: 5 }),
  veg("Имбирь", [80, 1.8, 0.8, 15.8], { shelf: 21 }),
  veg("Огурцы солёные", [11, 0.8, 0.1, 1.7], { gpp: 70, aliases: ["соленые огурцы", "маринованные огурцы"], shelf: 30 }),
  veg("Горошек зелёный консервированный", [55, 3.6, 0.1, 9.8], { cat: "grocery", aliases: ["горошек"] }),
  veg("Кукуруза консервированная", [119, 3.9, 1.2, 22.7], { cat: "grocery", aliases: ["кукуруза"] }),
  veg("Фасоль красная консервированная", [99, 6.7, 0.3, 17.4], { cat: "grocery", aliases: ["фасоль"] }),
  veg("Маслины без косточки", [166, 2.2, 10.7, 5.1], { cat: "grocery", aliases: ["оливки", "маслины"] }),

  // Фрукты и ягоды
  { name: "Яблоки", base: "g", cat: "fruits", n: [47, 0.4, 0.4, 9.8], gpp: 180, aliases: ["яблоко"], shelf: 30 },
  { name: "Бананы", base: "g", cat: "fruits", n: [96, 1.5, 0.2, 21.8], gpp: 120, aliases: ["банан"], shelf: 5 },
  { name: "Лимон", base: "g", cat: "fruits", n: [34, 0.9, 0.1, 3], gpp: 120, shelf: 21 },
  { name: "Ягоды замороженные", base: "g", cat: "frozen", n: [40, 0.8, 0.3, 8.5], aliases: ["ягодная смесь", "ягоды"], shelf: 180 },
  { name: "Клюква замороженная", base: "g", cat: "frozen", n: [28, 0.5, 0.2, 3.7], aliases: ["клюква"], shelf: 180 },
  { name: "Изюм", base: "g", cat: "grocery", n: [264, 2.9, 0.6, 66], shelf: 180 },
  { name: "Мята", base: "g", cat: "vegetables", n: [49, 3.7, 0.4, 6.8], shelf: 5 },

  // Мясо и птица
  { name: "Куриное филе", base: "g", cat: "meat", n: [113, 23.6, 1.9, 0.4], meat: true, aliases: ["курица", "куриная грудка", "филе курицы"], shelf: 3 },
  { name: "Куриные бёдра", base: "g", cat: "meat", n: [185, 21.3, 11, 0.1], meat: true, aliases: ["бедра куриные", "курица бедро"], shelf: 3 },
  { name: "Фарш говяжий", base: "g", cat: "meat", n: [254, 17.2, 20, 0], meat: true, aliases: ["говяжий фарш"], shelf: 2 },
  { name: "Фарш домашний (свинина и говядина)", base: "g", cat: "meat", n: [263, 15.6, 22.4, 0], meat: true, pork: true, aliases: ["фарш", "фарш свино-говяжий"], shelf: 2 },
  { name: "Говядина", base: "g", cat: "meat", n: [187, 18.9, 12.4, 0], meat: true, aliases: ["говяжья мякоть"], shelf: 3 },
  { name: "Свинина (шея)", base: "g", cat: "meat", n: [267, 13.5, 23.5, 0], meat: true, pork: true, aliases: ["свинина", "свиная шея"], shelf: 3 },
  { name: "Колбаса варёная", base: "g", cat: "meat", n: [257, 12.1, 22.8, 0], meat: true, pork: true, allergens: [], aliases: ["докторская колбаса", "колбаса"], shelf: 10 },

  // Рыба
  { name: "Филе минтая", base: "g", cat: "fish", n: [72, 15.9, 0.9, 0], meat: true, allergens: ["fish"], aliases: ["минтай", "белая рыба"], shelf: 2 },
  { name: "Лосось (филе)", base: "g", cat: "fish", n: [208, 20, 13.4, 0], meat: true, allergens: ["fish"], aliases: ["лосось", "сёмга", "семга", "форель"], shelf: 2 },
  { name: "Тунец консервированный", base: "g", cat: "grocery", n: [96, 22.5, 0.7, 0], meat: true, allergens: ["fish"], aliases: ["тунец"], shelf: 365 },
  { name: "Креветки варёно-мороженые", base: "g", cat: "frozen", n: [95, 18.9, 2.2, 0], meat: true, allergens: ["shellfish"], aliases: ["креветки"], shelf: 180 },

  // Молочное и яйца
  { name: "Яйца куриные", base: "pcs", cat: "dairy", n: [157, 12.7, 11.5, 0.7], gpp: 55, animal: true, allergens: ["eggs"], aliases: ["яйцо", "яйца"], shelf: 25 },
  { name: "Молоко 2,5%", base: "ml", cat: "dairy", n: [52, 2.8, 2.5, 4.7], gpm: 1.03, animal: true, allergens: ["milk"], aliases: ["молоко"], shelf: 7 },
  { name: "Кефир 2,5%", base: "ml", cat: "dairy", n: [50, 2.9, 2.5, 4], gpm: 1.03, animal: true, allergens: ["milk"], aliases: ["кефир"], shelf: 7 },
  { name: "Сметана 20%", base: "g", cat: "dairy", n: [206, 2.8, 20, 3.2], gpm: 1.01, animal: true, allergens: ["milk"], aliases: ["сметана"], shelf: 10 },
  { name: "Сливки 20%", base: "ml", cat: "dairy", n: [205, 2.8, 20, 3.7], gpm: 1.0, animal: true, allergens: ["milk"], aliases: ["сливки"], shelf: 10 },
  { name: "Творог 5%", base: "g", cat: "dairy", n: [121, 17.2, 5, 1.8], animal: true, allergens: ["milk"], aliases: ["творог"], shelf: 5 },
  { name: "Сыр твёрдый", base: "g", cat: "dairy", n: [356, 24, 29.5, 0], animal: true, allergens: ["milk"], aliases: ["сыр", "российский сыр", "голландский сыр"], shelf: 30 },
  { name: "Моцарелла", base: "g", cat: "dairy", n: [240, 18, 17, 2], animal: true, allergens: ["milk"], shelf: 14 },
  { name: "Брынза", base: "g", cat: "dairy", n: [260, 17.9, 20.1, 0], animal: true, allergens: ["milk"], aliases: ["фета", "сыр фета"], shelf: 14 },
  { name: "Масло сливочное 82,5%", base: "g", cat: "dairy", n: [748, 0.6, 82.5, 0.8], animal: true, allergens: ["milk"], aliases: ["сливочное масло", "масло"], shelf: 30 },
  { name: "Йогурт натуральный", base: "g", cat: "dairy", n: [68, 5, 3.2, 3.5], animal: true, allergens: ["milk"], aliases: ["йогурт"], shelf: 14 },

  // Бакалея
  { name: "Мука пшеничная", base: "g", cat: "grocery", n: [334, 10.3, 1.1, 68.9], gpm: 0.53, allergens: ["gluten"], aliases: ["мука"], shelf: 365 },
  { name: "Сахар", base: "g", cat: "grocery", n: [399, 0, 0, 99.8], gpm: 0.8, aliases: ["сахарный песок"], shelf: 730 },
  { name: "Соль", base: "g", cat: "spices", n: [0, 0, 0, 0], gpm: 1.2, staple: true },
  { name: "Перец чёрный молотый", base: "g", cat: "spices", n: [251, 10.4, 3.3, 38.3], gpm: 0.45, staple: true, aliases: ["перец", "черный перец"] },
  { name: "Лавровый лист", base: "g", cat: "spices", n: [313, 7.6, 8.4, 48.7], gpp: 0.2, staple: true, aliases: ["лаврушка"] },
  { name: "Вода", base: "ml", cat: "other", n: [0, 0, 0, 0], gpm: 1, staple: true },
  { name: "Масло подсолнечное", base: "ml", cat: "grocery", n: [899, 0, 99.9, 0], gpm: 0.92, aliases: ["растительное масло", "подсолнечное масло"], shelf: 365 },
  { name: "Масло оливковое", base: "ml", cat: "grocery", n: [898, 0, 99.8, 0], gpm: 0.91, aliases: ["оливковое масло"], shelf: 365 },
  { name: "Рис длиннозёрный", base: "g", cat: "grocery", n: [344, 6.7, 0.7, 78.9], gpm: 0.85, aliases: ["рис"], shelf: 365 },
  { name: "Рис круглозёрный", base: "g", cat: "grocery", n: [333, 7, 1, 74], gpm: 0.85, aliases: ["рис для каши", "краснодарский рис"], shelf: 365 },
  { name: "Гречка", base: "g", cat: "grocery", n: [313, 12.6, 3.3, 62.1], gpm: 0.8, aliases: ["гречневая крупа", "греча"], shelf: 365 },
  { name: "Макароны", base: "g", cat: "grocery", n: [337, 10.4, 1.1, 69.7], allergens: ["gluten"], aliases: ["рожки", "перья", "паста"], shelf: 730 },
  { name: "Спагетти", base: "g", cat: "grocery", n: [337, 10.4, 1.1, 69.7], allergens: ["gluten"], shelf: 730 },
  { name: "Лапша яичная", base: "g", cat: "grocery", n: [348, 11.5, 2.5, 71], allergens: ["gluten", "eggs"], animal: true, aliases: ["лапша", "вермишель"], shelf: 365 },
  { name: "Овсяные хлопья", base: "g", cat: "grocery", n: [352, 11.9, 7.2, 69.3], gpm: 0.4, allergens: ["gluten"], aliases: ["геркулес", "овсянка"], shelf: 365 },
  { name: "Манная крупа", base: "g", cat: "grocery", n: [333, 10.3, 1, 70.6], gpm: 0.65, allergens: ["gluten"], aliases: ["манка"], shelf: 365 },
  { name: "Чечевица красная", base: "g", cat: "grocery", n: [314, 24, 1.5, 53.8], gpm: 0.85, aliases: ["чечевица"], shelf: 365 },
  { name: "Разрыхлитель теста", base: "g", cat: "grocery", n: [79, 0, 0, 37.8], gpm: 0.9, aliases: ["разрыхлитель"], shelf: 365 },
  { name: "Сода пищевая", base: "g", cat: "grocery", n: [0, 0, 0, 0], gpm: 1.1, staple: true, aliases: ["сода"] },
  { name: "Ванильный сахар", base: "g", gpm: 0.8, cat: "grocery", n: [398, 0, 0, 99.5], aliases: ["ванилин"], shelf: 365 },
  { name: "Какао-порошок", base: "g", cat: "grocery", n: [289, 24.3, 15, 10.2], gpm: 0.5, aliases: ["какао"], shelf: 365 },
  { name: "Корица молотая", base: "g", cat: "spices", n: [247, 4, 1.2, 27.5], gpm: 0.55, aliases: ["корица"], shelf: 730 },
  { name: "Паприка молотая", base: "g", cat: "spices", n: [282, 14.1, 12.9, 19.5], gpm: 0.45, aliases: ["паприка"], shelf: 730 },
  { name: "Томатная паста", base: "g", cat: "grocery", n: [99, 4.8, 0.5, 19], gpm: 1.1, aliases: ["томат-паста"], shelf: 365 },
  { name: "Томаты в собственном соку", base: "g", cat: "grocery", n: [20, 1.1, 0.1, 3.5], aliases: ["консервированные томаты", "томаты консервированные"], shelf: 365 },
  { name: "Майонез", base: "g", cat: "grocery", n: [624, 2.8, 67, 3.7], gpm: 0.95, animal: true, allergens: ["eggs", "mustard"], shelf: 60 },
  { name: "Горчица", base: "g", cat: "spices", n: [162, 9.9, 12.7, 5.3], gpm: 1.05, allergens: ["mustard"], shelf: 180 },
  { name: "Соевый соус", base: "ml", cat: "spices", n: [51, 6, 0, 5.7], gpm: 1.15, allergens: ["soy", "gluten"], shelf: 365 },
  { name: "Уксус столовый 9%", base: "ml", cat: "spices", n: [11, 0, 0, 0], gpm: 1.01, aliases: ["уксус"], shelf: 730 },
  { name: "Мёд", base: "g", cat: "grocery", n: [329, 0.8, 0, 81.5], gpm: 1.4, animal: true, allergens: ["honey"], aliases: ["мед"], shelf: 730 },
  { name: "Грецкие орехи", base: "g", cat: "grocery", n: [654, 16.2, 60.8, 11.1], allergens: ["nuts"], aliases: ["орехи"], shelf: 180 },
  { name: "Кунжут", base: "g", gpm: 0.6, cat: "grocery", n: [565, 19.4, 48.7, 12.2], allergens: ["sesame"], shelf: 365 },
  { name: "Крахмал картофельный", base: "g", cat: "grocery", n: [313, 0.1, 0, 78.2], gpm: 0.65, aliases: ["крахмал"], shelf: 730 },
  { name: "Панировочные сухари", base: "g", cat: "grocery", n: [347, 9.7, 1.9, 77.6], allergens: ["gluten"], aliases: ["сухари"], shelf: 180 },
  { name: "Дрожжи сухие", base: "g", cat: "grocery", n: [325, 40, 7, 41], shelf: 365 },
  { name: "Чай чёрный", base: "g", cat: "drinks", n: null, aliases: ["чай"], shelf: 730 },


  // ── Расширение справочника (вторая волна каталога) ──
  veg("Баклажан", [24, 1.2, 0.1, 4.5], { gpp: 250, aliases: ["баклажаны"], shelf: 10 }),
  veg("Капуста цветная", [30, 2.5, 0.3, 4.2], { aliases: ["цветная капуста"], shelf: 7 }),
  veg("Капуста пекинская", [16, 1.2, 0.2, 2], { aliases: ["пекинская капуста"], shelf: 10 }),
  veg("Капуста квашеная", [23, 1.8, 0.1, 3], { aliases: ["квашеная капуста"], shelf: 30 }),
  veg("Шпинат", [22, 2.9, 0.3, 2], { shelf: 4 }),
  veg("Редис", [19, 1.2, 0.1, 3.4], { gpp: 20, aliases: ["редиска"], shelf: 7 }),
  veg("Стебель сельдерея", [13, 0.9, 0.1, 2.1], { gpp: 40, allergens: ["celery"], aliases: ["сельдерей"], shelf: 10 }),
  veg("Лук красный", [42, 1.4, 0, 9.1], { gpp: 100, aliases: ["красный лук", "ялтинский лук"], shelf: 30 }),
  veg("Лук-порей", [36, 2, 0, 8.2], { aliases: ["порей"], shelf: 14 }),
  veg("Перец чили", [40, 1.9, 0.4, 7.3], { gpp: 15, aliases: ["острый перец", "чили"], shelf: 10 }),
  veg("Кинза", [23, 2.1, 0.5, 1.9], { aliases: ["кориандр свежий"], shelf: 5 }),
  veg("Базилик", [27, 2.5, 0.6, 4.3], { shelf: 5 }),
  veg("Фасоль стручковая замороженная", [24, 2, 0.2, 3.6], { cat: "frozen", aliases: ["стручковая фасоль"], shelf: 180 }),
  veg("Овощная смесь замороженная", [40, 2, 0.3, 7], { cat: "frozen", aliases: ["замороженные овощи", "мексиканская смесь"], shelf: 180 }),
  veg("Грибы вешенки", [33, 3.3, 0.4, 3.8], { aliases: ["вешенки"], shelf: 5 }),
  veg("Грибы белые сушёные", [286, 30, 3.2, 9], { cat: "grocery", aliases: ["сушёные грибы", "белые грибы"], shelf: 365 }),
  veg("Нут консервированный", [139, 7, 2.7, 22], { cat: "grocery", aliases: ["нут"], shelf: 730 }),
  veg("Фасоль белая консервированная", [99, 6.7, 0.3, 17.4], { cat: "grocery", aliases: ["белая фасоль"], shelf: 730 }),
  veg("Оливки зелёные", [145, 1, 15, 3.8], { cat: "grocery", shelf: 730 }),
  veg("Авокадо", [160, 2, 14.7, 1.8], { cat: "fruits", gpp: 170, shelf: 5 }),

  { name: "Апельсины", base: "g", cat: "fruits", n: [43, 0.9, 0.2, 8.1], gpp: 200, aliases: ["апельсин"], shelf: 21 },
  { name: "Груши", base: "g", cat: "fruits", n: [47, 0.4, 0.3, 10.3], gpp: 170, aliases: ["груша"], shelf: 14 },
  { name: "Клубника", base: "g", cat: "fruits", n: [41, 0.8, 0.4, 7.5], aliases: ["земляника садовая"], shelf: 3 },
  { name: "Курага", base: "g", cat: "grocery", n: [232, 5.2, 0.3, 51], aliases: ["сушёные абрикосы"], shelf: 365 },
  { name: "Чернослив", base: "g", cat: "grocery", n: [231, 2.3, 0.7, 57.5], shelf: 365 },
  { name: "Лайм", base: "g", cat: "fruits", n: [16, 0.9, 0.1, 1.1], gpp: 70, shelf: 14 },

  { name: "Куриные голени", base: "g", cat: "meat", n: [158, 18.2, 9.4, 0], meat: true, aliases: ["голень куриная", "ножки куриные"], shelf: 3 },
  { name: "Куриная печень", base: "g", cat: "meat", n: [136, 19.1, 6.3, 0.6], meat: true, aliases: ["печень куриная", "печёнка"], shelf: 2 },
  { name: "Куриные крылья", base: "g", cat: "meat", n: [186, 19.2, 12.2, 0], meat: true, aliases: ["крылышки"], shelf: 3 },
  { name: "Фарш куриный", base: "g", cat: "meat", n: [143, 17.4, 8.1, 0], meat: true, aliases: ["куриный фарш"], shelf: 2 },
  { name: "Индейка (филе)", base: "g", cat: "meat", n: [114, 23.5, 1.5, 0], meat: true, aliases: ["индейка", "филе индейки"], shelf: 3 },
  { name: "Говяжья печень", base: "g", cat: "meat", n: [127, 17.9, 3.7, 5.3], meat: true, aliases: ["печень говяжья"], shelf: 2 },
  { name: "Свиные рёбра", base: "g", cat: "meat", n: [321, 15.2, 29, 0], meat: true, pork: true, aliases: ["рёбрышки", "ребра свиные"], shelf: 3 },
  { name: "Сосиски", base: "g", cat: "meat", n: [266, 11, 24, 1.6], gpp: 50, meat: true, pork: true, aliases: ["сосиска"], shelf: 14 },
  { name: "Бекон", base: "g", cat: "meat", n: [500, 23, 45, 0], meat: true, pork: true, shelf: 14 },
  { name: "Ветчина", base: "g", cat: "meat", n: [270, 14.3, 23.6, 0], meat: true, pork: true, shelf: 10 },

  { name: "Треска (филе)", base: "g", cat: "fish", n: [78, 17.7, 0.7, 0], meat: true, allergens: ["fish"], aliases: ["треска"], shelf: 2 },
  { name: "Скумбрия", base: "g", cat: "fish", n: [191, 18, 13.2, 0], meat: true, allergens: ["fish"], shelf: 2 },
  { name: "Сельдь слабосолёная (филе)", base: "g", cat: "fish", n: [217, 19.8, 15.4, 0], meat: true, allergens: ["fish"], aliases: ["сельдь", "селёдка"], shelf: 14 },
  { name: "Кальмары (тушки)", base: "g", cat: "fish", n: [100, 18, 2.2, 2], meat: true, allergens: ["shellfish"], aliases: ["кальмар"], shelf: 180 },
  { name: "Крабовые палочки", base: "g", cat: "fish", n: [88, 6, 1, 10], meat: true, allergens: ["fish", "eggs"], aliases: ["сурими"], shelf: 30 },
  { name: "Горбуша консервированная", base: "g", cat: "grocery", n: [136, 20.9, 5.9, 0], meat: true, allergens: ["fish"], aliases: ["консервы горбуша"], shelf: 730 },

  { name: "Сливки 10%", base: "ml", cat: "dairy", n: [119, 3, 10, 4], gpm: 1.0, animal: true, allergens: ["milk"], aliases: ["сливки для кофе"], shelf: 10 },
  { name: "Ряженка 4%", base: "ml", cat: "dairy", n: [67, 2.8, 4, 4.2], gpm: 1.03, animal: true, allergens: ["milk"], aliases: ["ряженка"], shelf: 7 },
  { name: "Сыр плавленый", base: "g", cat: "dairy", n: [257, 16.8, 20, 2.4], animal: true, allergens: ["milk"], aliases: ["плавленый сырок"], shelf: 60 },
  { name: "Сыр творожный (сливочный)", base: "g", cat: "dairy", n: [254, 6, 24, 3], animal: true, allergens: ["milk"], aliases: ["сливочный сыр", "творожный сыр"], shelf: 20 },
  { name: "Пармезан", base: "g", cat: "dairy", n: [392, 35.8, 25.8, 3.2], animal: true, allergens: ["milk"], shelf: 90 },
  { name: "Молоко сгущённое", base: "g", cat: "dairy", n: [320, 7.2, 8.5, 56], animal: true, allergens: ["milk"], aliases: ["сгущёнка", "сгущенка"], shelf: 365 },

  { name: "Пшено", base: "g", cat: "grocery", n: [342, 11.5, 3.3, 66.5], gpm: 0.85, aliases: ["пшённая крупа"], shelf: 270 },
  { name: "Перловка", base: "g", cat: "grocery", n: [320, 9.3, 1.1, 66.9], gpm: 0.85, allergens: ["gluten"], aliases: ["перловая крупа"], shelf: 365 },
  { name: "Булгур", base: "g", cat: "grocery", n: [342, 12.3, 1.3, 57.6], gpm: 0.75, allergens: ["gluten"], shelf: 365 },
  { name: "Кускус", base: "g", cat: "grocery", n: [376, 12.8, 0.6, 72.4], gpm: 0.75, allergens: ["gluten"], shelf: 365 },
  { name: "Горох колотый", base: "g", cat: "grocery", n: [298, 20.5, 2, 49.5], gpm: 0.85, aliases: ["горох"], shelf: 365 },
  { name: "Фасоль красная сухая", base: "g", cat: "grocery", n: [298, 21, 2, 47], aliases: ["сухая фасоль"], shelf: 365 },
  { name: "Рисовая лапша", base: "g", cat: "grocery", n: [364, 6, 0.6, 81], shelf: 365 },
  { name: "Тесто слоёное дрожжевое", base: "g", cat: "frozen", n: [362, 6, 22, 35], allergens: ["gluten", "milk", "eggs"], animal: true, aliases: ["слоёное тесто"], shelf: 90 },
  { name: "Желатин", base: "g", cat: "grocery", n: [355, 87.2, 0.4, 0.7], meat: true, shelf: 730 },
  { name: "Шоколад тёмный", base: "g", cat: "grocery", n: [539, 6.2, 35.4, 48.2], animal: true, allergens: ["milk", "soy"], aliases: ["горький шоколад", "шоколад"], shelf: 365 },
  { name: "Сахарная пудра", base: "g", cat: "grocery", n: [399, 0, 0, 99.8], gpm: 0.6, aliases: ["пудра"], shelf: 730 },
  { name: "Кокосовая стружка", base: "g", cat: "grocery", n: [592, 13, 65, 14], shelf: 365 },
  { name: "Семечки подсолнечника очищенные", base: "g", cat: "grocery", n: [578, 20.7, 52.9, 3.4], aliases: ["семечки"], shelf: 180 },
  { name: "Кетчуп", base: "g", cat: "grocery", n: [93, 1.8, 1, 22.2], gpm: 1.1, shelf: 180 },
  { name: "Аджика", base: "g", cat: "spices", n: [59, 1, 3.7, 5.8], aliases: ["аджика острая"], shelf: 180 },
  { name: "Хмели-сунели", base: "g", cat: "spices", n: [290, 12, 5, 45], gpm: 0.45, shelf: 730 },
  { name: "Куркума", base: "g", cat: "spices", n: [354, 7.8, 9.9, 64.9], gpm: 0.5, shelf: 730 },
  { name: "Карри (смесь)", base: "g", cat: "spices", n: [325, 12.7, 13.8, 55.8], gpm: 0.45, aliases: ["карри"], shelf: 730 },
  { name: "Зира", base: "g", cat: "spices", n: [375, 17.8, 22.3, 44.2], gpm: 0.45, aliases: ["кумин"], shelf: 730 },
  { name: "Прованские травы", base: "g", cat: "spices", n: [270, 9, 7, 45], gpm: 0.3, aliases: ["орегано", "итальянские травы"], shelf: 730 },
  { name: "Мускатный орех", base: "g", cat: "spices", n: [525, 5.8, 36.3, 28.5], gpm: 0.5, staple: true, shelf: 730 },
  { name: "Кофе молотый", base: "g", cat: "drinks", n: null, aliases: ["кофе"], shelf: 365 },
  { name: "Кисель в брикете", base: "g", cat: "grocery", n: [355, 0.7, 0.1, 88], shelf: 365 },

  // Хлеб
  { name: "Хлеб пшеничный (батон)", base: "g", cat: "bakery", n: [262, 7.5, 2.9, 50.9], allergens: ["gluten"], aliases: ["батон", "белый хлеб", "хлеб"], shelf: 4 },
  { name: "Хлеб ржаной", base: "g", cat: "bakery", n: [210, 6.6, 1.2, 40], allergens: ["gluten"], aliases: ["черный хлеб", "бородинский"], shelf: 4 },
  { name: "Лаваш тонкий", base: "g", cat: "bakery", n: [277, 9.1, 1.2, 56], allergens: ["gluten"], aliases: ["лаваш"], shelf: 5 },
];
