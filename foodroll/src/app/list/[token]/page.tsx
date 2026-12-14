import type { Metadata } from "next";
import { listByShareToken } from "@/server/repo/shopping";
import { SHOP_CATEGORIES } from "@/domain/shopping";
import { qty } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Список покупок — FoodRoll", robots: { index: false } };

/** Публичный просмотр списка по секретной ссылке (только чтение). */
export default async function SharedList({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const list = /^[A-Za-z0-9_-]{20,40}$/.test(token) ? await listByShareToken(token).catch(() => null) : null;
  if (!list) return <main className="mx-auto max-w-lg p-6"><h1 className="text-xl font-semibold">Список не найден</h1><p className="text-ink-soft">Ссылка устарела или доступ закрыт.</p></main>;
  const groups = new Map<string, typeof list.items>();
  for (const i of list.items.filter((x) => !x.isChecked)) groups.set(i.shopCategory, [...(groups.get(i.shopCategory) ?? []), i]);
  return (
    <main className="mx-auto max-w-lg p-5">
      <p className="text-sm text-ink-soft">FoodRoll</p>
      <h1 className="text-2xl font-semibold">{list.title}</h1>
      {[...groups].map(([cat, items]) => (
        <section key={cat} className="mt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{SHOP_CATEGORIES[cat] ?? "Другое"}</h2>
          <ul className="mt-1 divide-y divide-line rounded-2xl border border-line bg-surface">
            {items.map((i) => <li key={i.id} className="flex justify-between px-3 py-2"><span>{i.name}</span><span className="text-ink-soft">{qty(i.amount, i.unit)}</span></li>)}
          </ul>
        </section>
      ))}
      {groups.size === 0 && <p className="mt-4 text-ink-soft">Всё куплено 🎉</p>}
    </main>
  );
}
