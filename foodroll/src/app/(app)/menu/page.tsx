"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, CalendarDays, RefreshCw, ShoppingBasket, Trash2, Utensils } from "lucide-react";
import { useMe } from "@/components/providers";
import { FoodArt } from "@/components/food-art";
import { Button } from "@/components/ui/button";
import { Card, Chip, Empty, Notice, Segmented, Skeleton, Stepper, Switch } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { MEAL_TITLES, PLAN_PERIODS, type Meal } from "@/domain/menu";
import { HttpError, del, get, patch, post } from "@/lib/api";
import { haptic } from "@/lib/telegram";
import { minutes, todayIso } from "@/lib/utils";
import type { Plan, PlanItem } from "@/lib/types";

const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];

export default function MenuPage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number>(7);
  const [meals, setMeals] = useState<Meal[]>(["breakfast", "lunch", "dinner"]);
  const [people, setPeople] = useState(me.preferences.peopleCount);
  const [leftovers, setLeftovers] = useState(me.settings.modes.includes("batch"));
  const [edit, setEdit] = useState<PlanItem | null>(null);

  const q = useQuery({ queryKey: ["plan"], queryFn: () => get<{ plan: Plan | null }>("/plans") });
  const setPlan = (plan: Plan) => { qc.setQueryData(["plan"], { plan }); void qc.invalidateQueries({ queryKey: ["shopping"] }); };
  const gen = useMutation({
    mutationFn: () => post<{ plan: Plan }>("/plans", { days, meals, people, leftovers, startsOn: todayIso(me.settings.timezone) }),
    onSuccess: ({ plan }) => { haptic.success(); setOpen(false); setPlan(plan); toast.ok("Меню готово, список покупок обновлён"); },
    onError: (e) => toast.error(e instanceof HttpError && e.code === "pro_required" ? e : e),
  });
  const act = useMutation({
    mutationFn: (p: { id: number; body?: unknown; remove?: boolean }) => p.remove ? del<{ plan: Plan }>(`/plans/items/${p.id}`) : patch<{ plan: Plan }>(`/plans/items/${p.id}`, p.body),
    onSuccess: ({ plan }) => { haptic.success(); setEdit(null); setPlan(plan); },
    onError: (e) => toast.error(e),
  });

  const plan = q.data?.plan;
  const start = plan ? new Date(plan.startsOn + "T00:00:00") : null;
  const dayLabel = (i: number) => start ? new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "short" }).format(new Date(start.getTime() + i * 86400000)) : "";

  return (
    <div className="pt-safe px-4">
      <div className="flex items-center justify-between pt-5">
        <h1 className="text-2xl font-semibold">Меню</h1>
        {plan && <Button size="sm" variant="soft" onClick={() => setOpen(true)}><RefreshCw className="size-4" />Новое</Button>}
      </div>
      {q.isPending && <Skeleton className="mt-4 h-60" />}
      {q.isSuccess && !plan && (
        <Empty icon={<CalendarDays />} title="Спланируйте питание" text="Соберём меню на день, неделю или месяц с учётом ваших предпочтений и автоматически составим список покупок."
          action={<Button onClick={() => setOpen(true)}>Составить меню</Button>} />
      )}
      {plan && (
        <>
          <p className="mt-1 text-sm text-ink-soft">{plan.title} · {plan.people} чел.</p>
          <Link href="/shopping" className="mt-3 flex items-center gap-2 rounded-2xl bg-olive-soft px-4 py-3 text-sm text-olive"><ShoppingBasket className="size-4" />Список покупок по меню обновляется автоматически</Link>
          {Array.from({ length: plan.days }, (_, d) => {
            const items = plan.items.filter((i) => i.dayIndex === d);
            return (
              <section key={d} className="mt-5">
                <h2 className="mb-2 px-1 text-sm font-semibold capitalize text-ink-soft">{dayLabel(d)}</h2>
                <div className="flex flex-col gap-2">
                  {items.map((it) => (
                    <Card key={it.id} className="flex items-center gap-3 p-2.5">
                      <Link href={`/recipes/${it.recipe.slug}?servings=${it.servings}`} className="flex min-w-0 flex-1 items-center gap-3">
                        <FoodArt category={it.recipe.category} cover={it.recipe.coverPath} className="size-14 shrink-0 rounded-xl" />
                        <div className="min-w-0">
                          <p className="text-xs text-ink-soft">{MEAL_TITLES[it.meal]}{it.isLeftover && " · остатки со вчера"}</p>
                          <p className="truncate font-medium">{it.recipe.title}</p>
                          <p className="text-xs text-ink-soft">{minutes(it.recipe.totalMinutes)} · {it.servings} порц.</p>
                        </div>
                      </Link>
                      <Button variant="ghost" size="icon" onClick={() => setEdit(it)} aria-label="Изменить блюдо"><Utensils className="size-4" /></Button>
                    </Card>
                  ))}
                  {items.length === 0 && <p className="px-1 text-sm text-ink-soft">Нет блюд</p>}
                </div>
              </section>
            );
          })}
        </>
      )}

      <Sheet open={open} onOpenChange={setOpen} title="Новое меню" description="Текущее меню будет заменено">
        <p className="mb-1.5 text-sm font-medium">Период</p>
        <div className="flex flex-wrap gap-2">
          {PLAN_PERIODS.map((p) => {
            const locked = me.pro.limits && p.days > me.pro.limits.menuDays;
            return <Chip key={p.days} active={days === p.days} onClick={() => setDays(p.days)}>{p.title}{locked ? " · PRO" : ""}</Chip>;
          })}
        </div>
        <p className="mb-1.5 mt-4 text-sm font-medium">Приёмы пищи</p>
        <div className="flex gap-2">{MEALS.map((m) => <Chip key={m} active={meals.includes(m)} onClick={() => setMeals(meals.includes(m) ? meals.filter((x) => x !== m) : [...meals, m])}>{MEAL_TITLES[m]}</Chip>)}</div>
        <div className="mt-4 flex items-center justify-between"><span className="text-sm font-medium">Сколько человек</span><Stepper value={people} onChange={setPeople} label="Количество человек" /></div>
        <Switch checked={leftovers} onChange={setLeftovers} label="Готовить ужин на два дня" hint="Обед следующего дня — остатки ужина" />
        {me.pro.limits && days > me.pro.limits.menuDays && <Notice tone="terra">В бесплатной версии меню — до {me.pro.limits.menuDays} дней. <Link href="/profile/pro" className="underline">Подробнее о PRO</Link></Notice>}
        <Button block size="lg" className="mt-4" disabled={meals.length === 0} loading={gen.isPending} onClick={() => gen.mutate()}>Составить</Button>
      </Sheet>

      <Sheet open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit?.recipe.title ?? ""} description={edit ? `${MEAL_TITLES[edit.meal]}, ${dayLabel(edit.dayIndex)}` : ""}>
        {edit && plan && (
          <div className="flex flex-col gap-2">
            <Button variant="outline" onClick={() => act.mutate({ id: edit.id, body: { action: "replace" } })} loading={act.isPending}><RefreshCw className="size-4" />Заменить на другое</Button>
            <div className="flex items-center justify-between rounded-2xl border border-line px-3 py-2"><span className="text-sm">Порции</span>
              <Stepper value={edit.servings} onChange={(v) => { setEdit({ ...edit, servings: v }); act.mutate({ id: edit.id, body: { action: "servings", servings: v } }); }} label="Порции" />
            </div>
            <p className="mt-2 text-sm font-medium"><ArrowRightLeft className="mr-1 inline size-4" />Перенести на</p>
            <Segmented value={edit.meal} options={MEALS.map((m) => ({ value: m, label: MEAL_TITLES[m] }))} onChange={(m) => act.mutate({ id: edit.id, body: { action: "move", dayIndex: edit.dayIndex, meal: m } })} />
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 scrollbar-none">
              {Array.from({ length: plan.days }, (_, d) => <Chip key={d} active={d === edit.dayIndex} onClick={() => act.mutate({ id: edit.id, body: { action: "move", dayIndex: d, meal: edit.meal } })}>{dayLabel(d)}</Chip>)}
            </div>
            <Button variant="danger" className="mt-2" onClick={() => act.mutate({ id: edit.id, remove: true })}><Trash2 className="size-4" />Убрать из меню</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
