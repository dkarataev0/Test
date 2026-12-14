"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Plus, Refrigerator, Share2, ShoppingCart, Store as StoreIcon, Trash2, Users } from "lucide-react";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Badge, Card, Empty, Input, Notice, Segmented, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { SHOP_CATEGORIES } from "@/domain/shopping";
import { HttpError, del, get, patch, post, track } from "@/lib/api";
import { haptic, openExternal, shareToTelegram } from "@/lib/telegram";
import { cn, qty, rub } from "@/lib/utils";
import type { ShoppingItem, ShoppingList, Store } from "@/lib/types";

export default function ShoppingPage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [storesOpen, setStoresOpen] = useState(false);
  const [vvOpen, setVvOpen] = useState(false);
  const q = useQuery({ queryKey: ["shopping"], queryFn: () => get<ShoppingList>("/shopping"), refetchInterval: me.family ? 15_000 : false });
  const stores = useQuery({ queryKey: ["stores"], queryFn: () => get<Store[]>("/stores"), enabled: storesOpen });

  const add = useMutation({
    mutationFn: (n: string) => post<ShoppingList>("/shopping", { kind: "custom", name: n }),
    onSuccess: (l) => { qc.setQueryData(["shopping"], l); setName(""); haptic.tap(); },
    onError: (e) => toast.error(e),
  });
  const toggle = useMutation({
    mutationFn: (i: ShoppingItem) => patch<ShoppingItem>(`/shopping/items/${i.id}`, { version: i.version, isChecked: !i.isChecked }),
    onMutate: async (i) => {
      await qc.cancelQueries({ queryKey: ["shopping"] });
      const prev = qc.getQueryData<ShoppingList>(["shopping"]);
      if (prev) qc.setQueryData<ShoppingList>(["shopping"], { ...prev, items: prev.items.map((x) => x.id === i.id ? { ...x, isChecked: !x.isChecked } : x) });
      haptic.select();
      return { prev };
    },
    onError: (e, _i, ctx) => { if (ctx?.prev) qc.setQueryData(["shopping"], ctx.prev); if (!(e instanceof HttpError && e.status === 409)) toast.error(e); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["shopping"] }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => del(`/shopping/items/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["shopping"] }),
  });
  const clear = useMutation({ mutationFn: () => del<ShoppingList>("/shopping"), onSuccess: (l) => qc.setQueryData(["shopping"], l) });
  const toPantry = useMutation({
    mutationFn: async (items: ShoppingItem[]) => {
      const withIng = items.filter((i) => i.ingredientId);
      if (withIng.length) await post("/pantry", { items: withIng.map((i) => ({ ingredientId: i.ingredientId, status: "have", quantity: i.amount !== null && (i.unit === "g" || i.unit === "ml" || i.unit === "pcs") ? i.amount : null })), reason: "purchase" });
      await del("/shopping");
    },
    onSuccess: () => { haptic.success(); toast.ok("Купленное добавлено в холодильник"); void qc.invalidateQueries(); },
    onError: (e) => toast.error(e),
  });
  const share = useMutation({
    mutationFn: () => post<{ url: string }>("/shopping/share"),
    onSuccess: ({ url }) => shareToTelegram("Список покупок FoodRoll", url),
    onError: (e) => toast.error(e),
  });
  const handoff = useMutation({
    mutationFn: (p: { store: Store; kind: "link_open" | "list_copied" }) => post<{ url: string; text: string }>("/stores/handoff", { store: p.store.code, kind: p.kind }),
    onSuccess: async (r, p) => {
      track("store_opened", { store: p.store.code });
      if (p.kind === "list_copied") { await navigator.clipboard?.writeText(r.text).catch(() => {}); toast.ok("Список скопирован"); }
      else openExternal(r.url);
    },
    onError: (e) => toast.error(e),
  });

  const list = q.data;
  const groups = useMemo(() => {
    const m = new Map<string, ShoppingItem[]>();
    for (const i of list?.items.filter((x) => !x.isChecked) ?? []) m.set(i.shopCategory, [...(m.get(i.shopCategory) ?? []), i]);
    return [...m].sort(([a], [b]) => (SHOP_CATEGORIES[a] ?? a).localeCompare(SHOP_CATEGORIES[b] ?? b, "ru"));
  }, [list]);
  const checked = list?.items.filter((i) => i.isChecked) ?? [];

  return (
    <div className="pt-safe px-4">
      <div className="flex items-center justify-between pt-5">
        <div><h1 className="text-2xl font-semibold">Покупки</h1>{list?.isShared && <p className="flex items-center gap-1 text-xs text-olive"><Users className="size-3" />Общий список семьи</p>}</div>
        <div className="flex gap-1">
          <Link href="/fridge" className="grid size-10 place-items-center rounded-full bg-surface" aria-label="Мой холодильник"><Refrigerator className="size-5" /></Link>
          <button onClick={() => share.mutate()} className="grid size-10 place-items-center rounded-full bg-surface" aria-label="Поделиться списком"><Share2 className="size-5" /></button>
        </div>
      </div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(name.trim()); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Добавить: хлеб, бумажные полотенца…" maxLength={120} aria-label="Новая позиция" />
        <Button type="submit" size="icon" disabled={!name.trim()} loading={add.isPending} aria-label="Добавить"><Plus className="size-5" /></Button>
      </form>

      {q.isPending && <Skeleton className="mt-4 h-64" />}
      {list && list.items.length === 0 && <Empty icon={<ShoppingCart />} title="Список пуст" text="Добавьте рецепт в список или составьте меню — недостающие продукты появятся здесь." action={<Button asChild variant="soft"><Link href="/menu">Составить меню</Link></Button>} />}

      {groups.map(([cat, items]) => (
        <section key={cat} className="mt-4">
          <h2 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{SHOP_CATEGORIES[cat] ?? "Другое"}</h2>
          <Card className="divide-y divide-line">
            {items.map((i) => (
              <div key={i.id} className="flex items-center gap-3 px-3 py-2.5">
                <button onClick={() => toggle.mutate(i)} className="grid size-6 shrink-0 place-items-center rounded-lg border-2 border-line" aria-label={`Отметить ${i.name}`} />
                <button className="min-w-0 flex-1 text-left" onClick={() => toggle.mutate(i)}><span>{i.name}</span>{i.amount !== null && <span className="ml-2 text-sm text-ink-soft">{qty(i.amount, i.unit)}</span>}</button>
                <button onClick={() => remove.mutate(i.id)} className="grid size-8 place-items-center text-ink-soft" aria-label={`Удалить ${i.name}`}><Trash2 className="size-4" /></button>
              </div>
            ))}
          </Card>
        </section>
      ))}

      {checked.length > 0 && (
        <section className="mt-5">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Куплено · {checked.length}</h2>
            <button className="text-xs text-ink-soft underline" onClick={() => clear.mutate()}>Очистить</button>
          </div>
          <Card className="divide-y divide-line opacity-70">
            {checked.map((i) => (
              <button key={i.id} onClick={() => toggle.mutate(i)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                <span className="grid size-6 place-items-center rounded-lg bg-olive text-olive-ink"><Check className="size-4" /></span><span className="line-through">{i.name}</span>
              </button>
            ))}
          </Card>
          <Button variant="soft" block className="mt-2" onClick={() => toPantry.mutate(checked)} loading={toPantry.isPending}><Refrigerator className="size-4" />Разложить купленное в холодильник</Button>
        </section>
      )}

      {list && list.items.some((i) => !i.isChecked) && (
        <Button block size="lg" className="mt-6" onClick={() => setStoresOpen(true)}><StoreIcon className="size-5" />Купить в магазине</Button>
      )}

      <Sheet open={storesOpen} onOpenChange={setStoresOpen} title="Где купить" description="Список останется в FoodRoll и после перехода в магазин">
        {stores.isPending && <Skeleton className="h-40" />}
        <div className="flex flex-col gap-2">
          {stores.data?.map((s) => (
            <Card key={s.code} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{s.title}</p>
                {s.mode === "cart_link" ? <Badge tone="olive">корзина</Badge> : <Badge>переход на сайт</Badge>}
              </div>
              <div className="mt-2 flex gap-2">
                {s.mode === "cart_link" && s.code === "vkusvill"
                  ? <Button size="sm" className="flex-1" onClick={() => { setStoresOpen(false); setVvOpen(true); }}><ShoppingCart className="size-4" />Собрать корзину</Button>
                  : <Button size="sm" variant="outline" className="flex-1" onClick={() => handoff.mutate({ store: s, kind: "link_open" })}><ExternalLink className="size-4" />Открыть сайт</Button>}
                <Button size="sm" variant="ghost" onClick={() => handoff.mutate({ store: s, kind: "list_copied" })}><Copy className="size-4" />Скопировать список</Button>
              </div>
            </Card>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-soft">Автоматическая корзина появляется только для магазинов с проверенной интеграцией. Для остальных скопируйте список и откройте сайт магазина. Заказ оформляете вы сами — FoodRoll ничего не покупает и не оплачивает.</p>
      </Sheet>

      {vvOpen && <VkusvillCart onClose={() => setVvOpen(false)} />}
    </div>
  );
}

interface Proposal { lines: { itemId: number; name: string; need: { amount: number | null; unit: string | null }; status: string; options: { externalId: string; title: string; priceKopecks: number | null; packages: number; lineTotal: number | null }[]; chosen: string | null; allergenNote: string | null }[]; total: number; isComplete: boolean; note: string }

function VkusvillCart({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<"cheapest" | "best_match" | "popular">("best_match");
  const [choice, setChoice] = useState<Record<number, string | null>>({});
  const p = useQuery({ queryKey: ["vv", mode], queryFn: () => post<Proposal>("/stores/vkusvill/propose", { mode }), staleTime: 120_000 });
  const lines = p.data?.lines ?? [];
  const chosen = (l: Proposal["lines"][number]) => (l.itemId in choice ? choice[l.itemId] : l.chosen);
  const selected = lines.flatMap((l) => { const id = chosen(l); const o = l.options.find((x) => x.externalId === id); return o ? [{ l, o }] : []; });
  const total = selected.reduce((s, x) => s + (x.o.lineTotal ?? 0), 0);
  const create = useMutation({
    mutationFn: () => post<{ links: string[]; priceChanges: { itemId: number }[] }>("/stores/vkusvill/cart", { store: "vkusvill", lines: selected.map(({ l, o }) => ({ itemId: l.itemId, externalId: o.externalId, quantity: o.packages, expectedPriceKopecks: o.priceKopecks })) }),
    onSuccess: (r) => {
      if (r.priceChanges.length) toast.ok(`Цены изменились у ${r.priceChanges.length} товаров — проверьте корзину на сайте`);
      r.links.forEach((u) => openExternal(u));
      onClose();
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title="Корзина ВкусВилла" description="Проверьте товары перед переходом">
      <Segmented value={mode} onChange={setMode} options={[{ value: "best_match", label: "Точнее" }, { value: "cheapest", label: "Дешевле" }, { value: "popular", label: "Популярнее" }]} />
      {p.isPending && <Skeleton className="mt-3 h-48" />}
      {p.isError && <Notice>Не удалось получить товары: {p.error.message}</Notice>}
      <div className="mt-3 flex flex-col gap-2">
        {lines.map((l) => (
          <Card key={l.itemId} className="p-3">
            <div className="flex justify-between gap-2"><p className="font-medium">{l.name}</p><span className="text-xs text-ink-soft">{qty(l.need.amount, l.need.unit)}</span></div>
            {l.status === "not_found" && <p className="text-sm text-terra">Не нашли во ВкусВилле — останется в списке</p>}
            {l.options.length > 0 && (
              <select className="mt-2 h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm" value={chosen(l) ?? ""} onChange={(e) => setChoice({ ...choice, [l.itemId]: e.target.value || null })}>
                <option value="">Не добавлять</option>
                {l.options.map((o) => <option key={o.externalId} value={o.externalId}>{o.title} · {o.packages} шт · {o.lineTotal !== null ? rub(o.lineTotal) : "цена не указана"}</option>)}
              </select>
            )}
            {!chosen(l) && l.status === "needs_choice" && <p className="mt-1 text-xs text-warn">Нет точного совпадения — выберите вручную</p>}
          </Card>
        ))}
      </div>
      {lines.length > 0 && (
        <>
          <div className={cn("mt-3 flex justify-between font-semibold")}><span>Товары</span><span>{rub(total)}</span></div>
          <p className="text-xs text-ink-soft">{selected.length} из {lines.length} позиций · {p.data?.note} {lines[0]?.allergenNote}</p>
          <Button block size="lg" className="mt-3" disabled={selected.length === 0} loading={create.isPending} onClick={() => create.mutate()}>Перейти к корзине во ВкусВилле</Button>
        </>
      )}
    </Sheet>
  );
}
