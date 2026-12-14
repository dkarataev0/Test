/**
 * Поиск по-русски без внешних сервисов: нормализация (регистр, ё→е),
 * облегчённый стеммер (snowball-подобное отсечение окончаний), синонимы
 * и допуск опечаток (расстояние Левенштейна ≤ 1 для слов от 5 букв, ≤ 2 от 8).
 */
export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

const ENDINGS = [
  "иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими", "ая", "яя", "ое", "ее", "ые", "ие", "ой", "ей", "ий", "ый",
  "ов", "ев", "ам", "ям", "ах", "ях", "ом", "ем", "ую", "юю", "ия", "ья", "ие", "ье", "ию", "ью", "ии",
  "а", "я", "о", "е", "и", "ы", "у", "ю", "ь", "й",
].sort((a, b) => b.length - a.length);

export function stem(word: string): string {
  const w = normalize(word);
  if (w.length <= 3) return w;
  for (const e of ENDINGS) {
    if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length);
  }
  return w;
}

export function tokens(s: string): string[] {
  return normalize(s).split(" ").filter((t) => t.length > 1).map(stem);
}

export function levenshtein(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
      rowMin = Math.min(rowMin, prev[j]!);
    }
    if (rowMin > max) return max + 1;
  }
  return prev[b.length]!;
}

function allowedTypos(len: number): number {
  return len >= 8 ? 2 : len >= 5 ? 1 : 0;
}

export interface SearchDoc { id: number; title: string; ingredients: string[]; tags: string[]; category: string }
export type Synonyms = ReadonlyMap<string, readonly string[]>;

interface Indexed { id: number; title: Set<string>; other: Set<string> }

export function buildIndex(docs: readonly SearchDoc[]): Indexed[] {
  return docs.map((d) => ({
    id: d.id,
    title: new Set(tokens(d.title)),
    other: new Set([...d.ingredients.flatMap(tokens), ...d.tags.flatMap(tokens), ...tokens(d.category)]),
  }));
}

function expand(term: string, syn: Synonyms): string[] {
  const out = new Set([term]);
  for (const s of syn.get(term) ?? []) for (const t of tokens(s)) out.add(t);
  return [...out];
}

function matchIn(set: Set<string>, q: string): number {
  if (set.has(q)) return 1;
  let best = 0;
  for (const t of set) {
    if (q.length >= 3 && t.startsWith(q)) best = Math.max(best, 0.8);
    else {
      const allowed = allowedTypos(Math.min(q.length, t.length));
      if (allowed > 0 && levenshtein(q, t, allowed) <= allowed) best = Math.max(best, 0.6);
    }
  }
  return best;
}

/** Возвращает id документов по убыванию релевантности. Каждое слово запроса должно найтись. */
export function search(index: readonly Indexed[], query: string, synonyms: Synonyms = new Map()): { id: number; score: number }[] {
  const q = tokens(query);
  if (q.length === 0) return [];
  const synStemmed = new Map<string, string[]>();
  for (const [k, v] of synonyms) synStemmed.set(stem(k), [...v]);
  const res: { id: number; score: number }[] = [];
  for (const doc of index) {
    let score = 0;
    let ok = true;
    for (const term of q) {
      let best = 0;
      for (const t of expand(term, synStemmed)) {
        best = Math.max(best, matchIn(doc.title, t) * 2, matchIn(doc.other, t));
      }
      if (best === 0) { ok = false; break; }
      score += best;
    }
    if (ok) res.push({ id: doc.id, score });
  }
  return res.sort((a, b) => b.score - a.score || a.id - b.id);
}
