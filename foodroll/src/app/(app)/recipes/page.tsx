"use client";
import { Suspense, useDeferredValue, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Heart, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { RecipeRow, type Card } from "@/components/recipe-card";
import { Button } from "@/components/ui/button";
import { Chip, Empty, Input, Notice, Segmented, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { CATEGORIES } from "@/domain/categories";
import { get } from "@/lib/api";

type Sort = "relevance" | "fast" | "cheap" | "light";
interface Filters { category?: string; maxMinutes?: number; maxCostRub?: number; tag?: string; difficulty?: number; fromPantry: boolean; ignoreProfile: boolean; sort: Sort }

const TAGS = ["быстро", "дёшево", "для детей", "белковое", "постное", "вегетарианское", "для гостей", "заготовка"];

function Catalog() {
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q.trim());
  const [f, setF] = useState<Filters>({ fromPantry: sp.get("fromPantry") === "1", ignoreProfile: false, sort: "relevance", category: sp.get("category") ?? undefined });
  const [open, setOpen] = useState(false);
  const params = new URLSearchParams();
  if (dq) params.set("q", dq);
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== false && v !== "relevance") params.set(k, v === true ? "1" : String(v));

  const qy = useInfiniteQuery({
    queryKey: ["recipes", params.toString()],
    queryFn: ({ pageParam }) => get<{ items: (Card & { pantryMatch: number })[]; total: number; hiddenByProfile: number }>(`/recipes?${params}&limit=20&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, all) => { const n = all.reduce((s, p) => s + p.items.length, 0); return n < last.total ? n : undefined; },
  });
  const items = qy.data?.pages.flatMap((p) => p.items) ?? [];
  const total = qy.data?.pages[0]?.total ?? 0;
  const hidden = qy.data?.pages[0]?.hiddenByProfile ?? 0;
  const active = [f.maxMinutes, f.maxCostRub, f.tag, f.difficulty].filter(Boolean).length + (f.ignoreProfile ? 1 : 0);

  return (
    <div className="pt-safe px-4">
      <div className="flex items-center justify-between pt-5">
        <h1 className="text-2xl font-semibold">Рецепты</h1>
        <Link href="/profile/favorites" className="grid size-10 place-items-center rounded-full bg-surface" aria-label="Избранное"><Heart className="size-5" /></Link>
      </div>
      <div className="sticky top-0 z-10 -mx-4 bg-milk px-4 pb-2 pt-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Блюдо или продукт: «котлеты», «из курицы»" className="pl-9 pr-9" aria-label="Поиск рецептов" enterKeyHint="search" />
            {q && <button className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center" onClick={() => setQ("")} aria-label="Очистить"><X className="size-4" /></button>}
          </div>
          <Button variant="outline" size="icon" onClick={() => setOpen(true)} aria-label="Фильтры" className="relative">
            <SlidersHorizontal className="size-5" />
            {active > 0 && <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-terra text-[11px] text-white">{active}</span>}
          </Button>
        </div>
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 scrollbar-none">
          <Chip active={f.fromPantry} onClick={() => setF({ ...f, fromPantry: !f.fromPantry })}>Из того, что есть</Chip>
          <Chip active={!f.category} onClick={() => setF({ ...f, category: undefined })}>Все</Chip>
          {CATEGORIES.map((c) => <Chip key={c.code} active={f.category === c.code} onClick={() => setF({ ...f, category: f.category === c.code ? undefined : c.code })}>{c.title}</Chip>)}
        </div>
      </div>

      {hidden > 0 && !f.ignoreProfile && <p className="mb-2 text-xs text-ink-soft">Скрыто {hidden} по вашим аллергиям и ограничениям.</p>}
      {f.ignoreProfile && <Notice tone="terra">Показаны все рецепты, включая неподходящие по вашему профилю. Проверяйте состав.</Notice>}

      <div className="mt-2 flex flex-col gap-2.5">
        {qy.isPending && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[100px]" />)}
        {items.map((r) => <RecipeRow key={r.id} r={r} />)}
      </div>
      {qy.isSuccess && total === 0 && (
        <Empty icon={<Search />} title="Ничего не нашлось" text={f.fromPantry ? "Добавьте продукты в холодильник — подберём рецепты под них." : "Попробуйте другое слово или уберите фильтры."}
          action={f.fromPantry ? <Button asChild variant="soft"><Link href="/fridge">Открыть холодильник</Link></Button> : undefined} />
      )}
      {qy.hasNextPage && <Button variant="ghost" block className="mt-3" onClick={() => qy.fetchNextPage()} loading={qy.isFetchingNextPage}>Показать ещё</Button>}
      {qy.isError && <Notice>Не удалось загрузить. <button className="underline" onClick={() => qy.refetch()}>Повторить</button></Notice>}

      <Sheet open={open} onOpenChange={setOpen} title="Фильтры">
        <p className="mb-1.5 text-sm font-medium">Сортировка</p>
        <Segmented value={f.sort} onChange={(sort) => setF({ ...f, sort })} options={[{ value: "relevance", label: "Подходящие" }, { value: "fast", label: "Быстрые" }, { value: "cheap", label: "Дешёвые" }, { value: "light", label: "Лёгкие" }]} />
        <p className="mb-1.5 mt-4 text-sm font-medium">Время</p>
        <div className="flex flex-wrap gap-2">{[15, 30, 45, 60].map((m) => <Chip key={m} active={f.maxMinutes === m} onClick={() => setF({ ...f, maxMinutes: f.maxMinutes === m ? undefined : m })}>до {m} мин</Chip>)}</div>
        <p className="mb-1.5 mt-4 text-sm font-medium">Стоимость порции</p>
        <div className="flex flex-wrap gap-2">{[100, 150, 250, 400].map((m) => <Chip key={m} active={f.maxCostRub === m} onClick={() => setF({ ...f, maxCostRub: f.maxCostRub === m ? undefined : m })}>до {m} ₽</Chip>)}</div>
        <p className="mb-1.5 mt-4 text-sm font-medium">Сложность</p>
        <div className="flex flex-wrap gap-2">{[{ v: 1, t: "Просто" }, { v: 2, t: "Средне" }].map((d) => <Chip key={d.v} active={f.difficulty === d.v} onClick={() => setF({ ...f, difficulty: f.difficulty === d.v ? undefined : d.v })}>{d.t}</Chip>)}</div>
        <p className="mb-1.5 mt-4 text-sm font-medium">Особенности</p>
        <div className="flex flex-wrap gap-2">{TAGS.map((t) => <Chip key={t} active={f.tag === t} onClick={() => setF({ ...f, tag: f.tag === t ? undefined : t })}>{t}</Chip>)}</div>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={f.ignoreProfile} onChange={(e) => setF({ ...f, ignoreProfile: e.target.checked })} />Показывать и неподходящие по профилю</label>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setF({ fromPantry: false, ignoreProfile: false, sort: "relevance" })}>Сбросить</Button>
          <Button onClick={() => setOpen(false)}>Показать {total}</Button>
        </div>
      </Sheet>
    </div>
  );
}

export default function RecipesPage() {
  return <Suspense><Catalog /></Suspense>;
}
