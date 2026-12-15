"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat, Clock, Dices, Flame, Heart, Refrigerator, ShoppingBasket, ShoppingCart, Sparkles, Timer, Wallet } from "lucide-react";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Badge, Card, Chip, Notice } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { FoodArt } from "@/components/food-art";
import { Wordmark } from "@/components/brand";
import { CostLabel, type Card as RecipeCardT } from "@/components/recipe-card";
import { CATEGORIES, MODES } from "@/domain/categories";
import { REJECT_REASONS } from "@/domain/recommend";
import { get, patch, post, track } from "@/lib/api";
import { haptic } from "@/lib/telegram";
import { cn, minutes, rub } from "@/lib/utils";
import type { RecipeDetail } from "@/lib/types";

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер";
}

export default function Home() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [category, setCategory] = useState<string | undefined>();
  const [fromPantry, setFromPantry] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [modes, setModes] = useState<string[]>(me.settings.modes);
  const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  const roll = useMutation({
    mutationFn: () => post<{ card: (RecipeCardT & { pantryMatch: number }) | null; reasons: string[] }>("/recommend", { category, onlyFromPantry: fromPantry || undefined }),
    onMutate: () => { setRolling(true); haptic.roll(); },
    onSettled: () => setTimeout(() => setRolling(false), 350),
    onSuccess: (r) => { if (r.card) track("recommend_shown", { recipeId: r.card.id }); },
    onError: (e) => toast.error(e),
  });
  const card = roll.data?.card ?? null;
  const detail = useQuery({
    queryKey: ["recipe", card?.slug, me.preferences.peopleCount],
    queryFn: () => get<RecipeDetail>(`/recipes/${card!.slug}?servings=${me.preferences.peopleCount}`),
    enabled: Boolean(card),
  });

  const reject = useMutation({
    mutationFn: (reason: string) => post("/feedback", { recipeId: card!.id, kind: "reject", reason }),
    onSuccess: () => { setRejectOpen(false); roll.mutate(); },
  });
  const fav = useMutation({
    mutationFn: (on: boolean) => post("/favorites", { recipeId: card!.id, on }),
    onSuccess: (_, on) => { haptic.success(); toast.ok(on ? "Добавлено в избранное" : "Убрано из избранного"); void qc.invalidateQueries({ queryKey: ["recipe", card?.slug] }); void qc.invalidateQueries({ queryKey: ["favorites"] }); },
    onError: (e) => toast.error(e),
  });
  const toList = useMutation({
    mutationFn: () => post("/shopping", { kind: "recipe", recipeId: card!.id, servings: me.preferences.peopleCount }),
    onSuccess: () => { haptic.success(); void qc.invalidateQueries({ queryKey: ["shopping"] }); toast.ok("Недостающее добавлено в список"); },
    onError: (e) => toast.error(e),
  });
  const saveModes = useMutation({
    mutationFn: (m: string[]) => patch("/me/settings", { modes: m }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  const toggleMode = (code: string) => {
    const next = modes.includes(code) ? modes.filter((m) => m !== code) : [...modes, code];
    setModes(next);
    saveModes.mutate(next);
  };

  const d = detail.data;
  return (
    <div className="pt-safe px-4">
      <header className="brand-panel relative mt-4 overflow-hidden rounded-[28px] px-5 pb-5 pt-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/hero-pasta.webp" alt="" aria-hidden className="pointer-events-none absolute -right-10 top-0 h-full w-auto max-w-none opacity-90 [mask-image:linear-gradient(to_right,transparent,black_35%)]" />
        <div className="relative max-w-[68%]">
          <Wordmark size="sm" className="items-start" />
          <p className="mt-3 text-xs capitalize text-[#fff4e4]/70">{weekday}</p>
          <h1 className="font-display text-[26px] leading-[1.1]">{greeting()},<br />{me.user.firstName || "друг"}!</h1>
          <p className="mt-3 inline-block rounded-full bg-flame px-3 py-1.5 text-[13px] font-bold glow-flame">Подберу, что приготовить сегодня</p>
        </div>
      </header>

      {me.cooking && (
        <Link href={`/cook/${me.cooking.slug}`} className="mt-4 flex items-center gap-3 rounded-2xl bg-terra-soft px-4 py-3 text-terra">
          <Timer className="size-5" /><span className="flex-1 text-sm font-medium">Продолжить готовку — шаг {me.cooking.currentStep + 1}</span>
        </Link>
      )}

      <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none" aria-label="Категории">
        <Chip active={!category} onClick={() => setCategory(undefined)}>Любое</Chip>
        {CATEGORIES.map((c) => <Chip key={c.code} active={category === c.code} onClick={() => setCategory(category === c.code ? undefined : c.code)}>{c.title}</Chip>)}
      </div>

      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none" aria-label="Режимы">
        {MODES.slice(0, 6).map((m) => (
          <button key={m.code} onClick={() => toggleMode(m.code)} aria-pressed={modes.includes(m.code)}
            className={cn("shrink-0 rounded-full border px-3 py-1 text-xs", modes.includes(m.code) ? "border-terra bg-terra-soft text-terra" : "border-line text-ink-soft")}>
            {m.title}
          </button>
        ))}
      </div>

      <Button size="lg" block className="mt-5 h-16 rounded-full text-lg font-extrabold" onClick={() => roll.mutate()} loading={roll.isPending && !card}>
        <Dices className={cn("size-6", rolling && "animate-roll")} />Что приготовить?
      </Button>
      <label className="mt-3 flex items-center justify-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" className="size-4 accent-[var(--color-olive)]" checked={fromPantry} onChange={(e) => setFromPantry(e.target.checked)} />
        Только из того, что есть дома
      </label>

      {roll.isSuccess && !card && (
        <Notice>Не нашлось блюда под эти условия. Попробуйте другую категорию или ослабьте ограничения в профиле.</Notice>
      )}

      {card && (
        <Card className={cn("mt-5 overflow-hidden", rolling ? "opacity-60" : "animate-rise")} key={card.id}>
          <div className="relative">
            <FoodArt category={card.category} cover={card.coverPath} className="h-44 w-full" />
            {card.coverIsAi && <span className="absolute bottom-2 right-3 rounded-full bg-black/35 px-2 py-0.5 text-[11px] text-white">иллюстрация (ИИ)</span>}
          </div>
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-xl font-extrabold leading-snug">{card.title}</h2>
              {card.isAiGenerated && <Badge tone="terra"><Sparkles className="size-3" />ИИ</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink-soft">{card.description}</p>
            {roll.data?.reasons.length ? <p className="mt-2 text-xs font-semibold text-basil">✓ {roll.data.reasons.join(" · ")}</p> : null}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div className="flex items-center gap-2 rounded-xl bg-cream px-3 py-2"><Clock className="size-4 text-ink-soft" /><dd>{minutes(card.totalMinutes)}</dd></div>
              <div className="flex items-center gap-2 rounded-xl bg-cream px-3 py-2"><Flame className="size-4 text-ink-soft" /><dd>{card.kcalPerPortion !== null ? `${card.kcalPerPortion} ккал/порц.` : "КБЖУ уточняется"}</dd></div>
              <div className="col-span-2 flex items-center gap-2 rounded-xl bg-cream px-3 py-2">
                <Wallet className="size-4 text-ink-soft" />
                <dd className="flex-1">
                  {d ? (d.cost.pricedLines > 0 ? <>Блюдо на {d.servings} {d.servings === 1 ? "порцию" : "порц."}: {d.cost.isComplete ? "≈" : "от"} {rub(d.cost.usedCost)} · <CostLabel c={card} /></> : "Нет данных о ценах") : <CostLabel c={card} />}
                </dd>
              </div>
            </dl>
            {d && (
              <p className="mt-2 text-sm">
                <span className="font-bold text-basil">Есть: {d.cost.counts.have}</span> · <span className="font-bold text-terra">Купить: {d.cost.counts.buy}</span>
                {d.cost.purchaseCost > 0 && <> · докупить ≈ {rub(d.cost.purchaseCost)}</>}
              </p>
            )}
            {(card.hasDemoPrices || (d && !d.cost.isComplete && d.cost.pricedLines > 0)) && (
              <p className="mt-1 text-xs text-ink-soft">{card.hasDemoPrices ? "* Демо-цены, не реальные. " : ""}{d && !d.cost.isComplete ? "Не для всех продуктов есть цены." : ""}</p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button asChild className="col-span-2"><Link href={`/recipes/${card.slug}`} onClick={() => track("recipe_opened", { from: "home" })}><ChefHat className="size-4" />Открыть рецепт</Link></Button>
              <Button variant="outline" onClick={() => setRejectOpen(true)}><Dices className="size-4" />Другое</Button>
              <Button variant="outline" onClick={() => toList.mutate()} loading={toList.isPending}><ShoppingBasket className="size-4" />В список</Button>
              <Button variant="ghost" className="col-span-2" onClick={() => fav.mutate(!d?.isFavorite)} loading={fav.isPending}>
                <Heart className={cn("size-4", d?.isFavorite && "fill-terra text-terra")} />{d?.isFavorite ? "В избранном" : "В избранное"}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <nav className="brand-panel mt-6 grid grid-cols-3 gap-2 rounded-[28px] p-3" aria-label="Быстрые разделы">
        {[
          { href: "/fridge", icon: Refrigerator, title: "Мой холодильник" },
          { href: "/recipes?fromPantry=1", icon: Sparkles, title: "Из того, что есть" },
          { href: "/shopping", icon: ShoppingCart, title: "Список покупок" },
        ].map(({ href, icon: Icon, title }) => (
          <Link key={href} href={href} className="glass-tile flex flex-col items-center gap-2 rounded-2xl px-2 py-3 text-center active:scale-[.98] transition">
            <Icon className="size-7 text-[var(--color-glow)]" strokeWidth={1.8} />
            <span className="text-[13px] font-bold leading-tight">{title}</span>
          </Link>
        ))}
      </nav>

      <Sheet open={rejectOpen} onOpenChange={setRejectOpen} title="Почему не подходит?" description="Учтём в следующих подсказках">
        <div className="grid grid-cols-2 gap-2">
          {REJECT_REASONS.map((r) => <Button key={r.code} variant="outline" onClick={() => reject.mutate(r.code)} disabled={reject.isPending}>{r.title}</Button>)}
        </div>
        <Button variant="ghost" block className="mt-2" onClick={() => { setRejectOpen(false); roll.mutate(); }}>Просто покажи другое</Button>
      </Sheet>
    </div>
  );
}
