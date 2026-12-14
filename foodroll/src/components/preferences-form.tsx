"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { Me } from "./providers";
import { Chip, Input, Stepper } from "./ui/misc";
import { ALLERGENS, CATEGORIES, DIETS, EQUIPMENT } from "@/domain/categories";
import { get } from "@/lib/api";

export type Prefs = Me["preferences"];
const STORES = [["vkusvill", "ВкусВилл"], ["kuper", "Купер"], ["pyaterochka", "Пятёрочка"], ["magnit", "Магнит"], ["perekrestok", "Перекрёсток"], ["lenta", "Лента"], ["samokat", "Самокат"], ["lavka", "Яндекс Лавка"]] as const;

const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className="mt-6"><h3 className="font-semibold">{title}</h3>{hint && <p className="text-xs text-ink-soft">{hint}</p>}<div className="mt-2">{children}</div></section>;
}

export function PreferencesForm({ value, onChange, steps = "all" }: { value: Prefs; onChange: (p: Prefs) => void; steps?: "all" | 1 | 2 | 3 }) {
  const set = (p: Partial<Prefs>) => onChange({ ...value, ...p });
  const [term, setTerm] = useState("");
  const ing = useQuery({ queryKey: ["ingredients", term], queryFn: () => get<{ id: number; name: string }[]>(`/ingredients?q=${encodeURIComponent(term)}`), enabled: term.length > 1 });
  const [names, setNames] = useState<Record<number, string>>({});
  const missing = value.dislikedIngredients.filter((id) => !names[id]);
  useQuery({
    queryKey: ["ingredients-ids", missing.join(",")],
    queryFn: async () => { const r = await get<{ id: number; name: string }[]>(`/ingredients?ids=${missing.join(",")}`); setNames((n) => ({ ...n, ...Object.fromEntries(r.map((i) => [i.id, i.name])) })); return r; },
    enabled: missing.length > 0,
  });
  const show = (n: 1 | 2 | 3) => steps === "all" || steps === n;
  return (
    <div>
      {show(1) && (
        <>
          <Section title="Сколько человек обычно ест?"><Stepper value={value.peopleCount} onChange={(peopleCount) => set({ peopleCount })} label="Количество человек" /></Section>
          <Section title="Город" hint="Для цен и магазинов"><Input value={value.city ?? ""} onChange={(e) => set({ city: e.target.value || null })} placeholder="Москва" maxLength={80} /></Section>
          <Section title="Что любите готовить?">
            <div className="flex flex-wrap gap-2">{CATEGORIES.map((c) => <Chip key={c.code} active={value.favoriteCategories.includes(c.code)} onClick={() => set({ favoriteCategories: toggle(value.favoriteCategories, c.code) })}>{c.title}</Chip>)}</div>
          </Section>
        </>
      )}
      {show(2) && (
        <>
          <Section title="Аллергии" hint="Рецепты с этими продуктами не будут предлагаться">
            <div className="flex flex-wrap gap-2">{ALLERGENS.map((a) => <Chip key={a.code} active={value.allergens.includes(a.code)} onClick={() => set({ allergens: toggle(value.allergens, a.code) })}>{a.title}</Chip>)}</div>
          </Section>
          <Section title="Питание">
            <div className="flex flex-wrap gap-2">{DIETS.map((d) => <Chip key={d.code} active={value.diets.includes(d.code)} onClick={() => set({ diets: toggle(value.diets, d.code) })}>{d.title}</Chip>)}</div>
          </Section>
          <Section title="Не люблю" hint="Исключим блюда с этими продуктами">
            <div className="mb-2 flex flex-wrap gap-2">
              {value.dislikedIngredients.map((id) => <Chip key={id} active onClick={() => set({ dislikedIngredients: value.dislikedIngredients.filter((x) => x !== id) })}>{names[id] ?? "…"} <X className="ml-1 inline size-3" /></Chip>)}
            </div>
            <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Например, лук" />
            {term.length > 1 && <div className="mt-1 flex flex-wrap gap-2">{ing.data?.slice(0, 8).map((i) => <Chip key={i.id} onClick={() => { setNames({ ...names, [i.id]: i.name }); set({ dislikedIngredients: [...new Set([...value.dislikedIngredients, i.id])] }); setTerm(""); }}>+ {i.name}</Chip>)}</div>}
          </Section>
        </>
      )}
      {show(3) && (
        <>
          <Section title="Бюджет на порцию">
            <div className="flex flex-wrap gap-2">{[null, 100, 150, 250, 400].map((b) => <Chip key={String(b)} active={value.budgetPerPortionRub === b} onClick={() => set({ budgetPerPortionRub: b })}>{b ? `до ${b} ₽` : "Не важно"}</Chip>)}</div>
          </Section>
          <Section title="Время на готовку">
            <div className="flex flex-wrap gap-2">{[null, 20, 30, 45, 60].map((m) => <Chip key={String(m)} active={value.maxCookMinutes === m} onClick={() => set({ maxCookMinutes: m })}>{m ? `до ${m} мин` : "Не важно"}</Chip>)}</div>
          </Section>
          <Section title="Что есть на кухне" hint="Если не отметить, техника не учитывается">
            <div className="flex flex-wrap gap-2">{EQUIPMENT.map((e) => <Chip key={e.code} active={value.equipment.includes(e.code)} onClick={() => set({ equipment: toggle(value.equipment, e.code) })}>{e.title}</Chip>)}</div>
          </Section>
          <Section title="Где покупаете продукты">
            <div className="flex flex-wrap gap-2">{STORES.map(([c, t]) => <Chip key={c} active={value.preferredStores.includes(c)} onClick={() => set({ preferredStores: toggle(value.preferredStores, c) })}>{t}</Chip>)}</div>
          </Section>
        </>
      )}
    </div>
  );
}
