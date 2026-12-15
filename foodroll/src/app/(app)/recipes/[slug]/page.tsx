"use client";
import { AI_ILLUSTRATION_LICENSE } from "@/domain/images";
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChefHat, Clock, Flag, Flame, Heart, Info, Share2, ShoppingBasket, Sparkles, Thermometer, Timer } from "lucide-react";
import { BackLink } from "@/components/back-button";
import { FoodArt } from "@/components/food-art";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Badge, Card, Notice, SectionTitle, Skeleton, Stepper } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { ALLERGENS, EQUIPMENT, categoryTitle } from "@/domain/categories";
import { get, post, track } from "@/lib/api";
import { haptic, openExternal, shareToTelegram } from "@/lib/telegram";
import { cn, minutes, rub } from "@/lib/utils";
import type { RecipeDetail } from "@/lib/types";

const STATUS = {
  have: { label: "есть", cls: "text-olive" }, staple: { label: "", cls: "text-ink-soft" }, partial: { label: "не хватает", cls: "text-terra" },
  buy: { label: "купить", cls: "text-terra" }, optional: { label: "по желанию", cls: "text-ink-soft" }, unknown_unit: { label: "купить", cls: "text-terra" },
} as const;

export default function RecipePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [servings, setServings] = useState<number | null>(null);
  const [report, setReport] = useState(false);
  const [reportText, setReportText] = useState("");
  const s = servings ?? me.preferences.peopleCount;

  const q = useQuery({ queryKey: ["recipe", slug, s], queryFn: () => get<RecipeDetail>(`/recipes/${slug}?servings=${s}&track=${servings === null ? 1 : 0}`), placeholderData: (prev) => prev });
  const r = q.data;
  useEffect(() => { if (r) track("recipe_opened", { recipeId: r.id }); }, [r?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fav = useMutation({
    mutationFn: (on: boolean) => post("/favorites", { recipeId: r!.id, on }),
    onSuccess: () => { haptic.success(); void qc.invalidateQueries({ queryKey: ["recipe", slug] }); void qc.invalidateQueries({ queryKey: ["favorites"] }); },
    onError: (e) => toast.error(e),
  });
  const toList = useMutation({
    mutationFn: () => post("/shopping", { kind: "recipe", recipeId: r!.id, servings: s }),
    onSuccess: () => { haptic.success(); void qc.invalidateQueries({ queryKey: ["shopping"] }); toast.ok("Недостающее добавлено в список покупок"); },
    onError: (e) => toast.error(e),
  });
  const sendReport = useMutation({
    mutationFn: () => post("/reports", { recipeId: r!.id, kind: "recipe_error", message: reportText }),
    onSuccess: () => { setReport(false); setReportText(""); toast.ok("Спасибо! Проверим рецепт."); },
    onError: (e) => toast.error(e),
  });

  const groups = useMemo(() => {
    const m = new Map<string, RecipeDetail["ingredients"]>();
    for (const i of r?.ingredients ?? []) m.set(i.group ?? "", [...(m.get(i.group ?? "") ?? []), i]);
    return [...m];
  }, [r]);

  if (q.isPending) return <div className="p-4"><Skeleton className="h-64" /><Skeleton className="mt-4 h-8 w-2/3" /><Skeleton className="mt-2 h-24" /></div>;
  if (q.isError || !r) return <div className="p-6"><BackLink fallback="/recipes" /><Notice>{q.error instanceof Error ? q.error.message : "Рецепт не найден"}</Notice></div>;

  const isAiCover = r.coverCredit?.license === AI_ILLUSTRATION_LICENSE;
  const allergenTitles = r.allergens.map((a) => ALLERGENS.find((x) => x.code === a)?.title ?? a);
  return (
    <article className="pb-28">
      <div className="relative">
        <FoodArt category={r.category} cover={r.coverPath} className="h-64 w-full" />
        <div className="absolute left-3 top-[calc(var(--safe-top)+12px)]"><BackLink fallback="/recipes" /></div>
        {(!r.coverPath || isAiCover) && <span className="absolute bottom-2 right-3 rounded-full bg-black/35 px-2 py-0.5 text-[11px] text-white">{isAiCover ? "иллюстрация (ИИ)" : "иллюстрация"}</span>}
      </div>
      {r.coverCredit && !isAiCover && (
        <p className="px-4 pt-1.5 text-[11px] leading-snug text-ink-soft">
          Фото: {r.coverCredit.sourceUrl
            ? <button className="underline" onClick={() => openExternal(r.coverCredit!.sourceUrl!)}>{r.coverCredit.author || "автор"}</button>
            : r.coverCredit.author || "автор"}
          {" · "}{r.coverCredit.licenseUrl
            ? <button className="underline" onClick={() => openExternal(r.coverCredit!.licenseUrl!)}>{r.coverCredit.license}</button>
            : r.coverCredit.license}
          {r.coverCredit.sourceUrl?.includes("wikimedia.org") && " · Wikimedia Commons"}
        </p>
      )}
      <div className="px-4">
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge>{categoryTitle(r.category)}</Badge>
          {r.cuisine && <Badge>{r.cuisine}</Badge>}
          {r.isAiGenerated && <Badge tone="terra"><Sparkles className="size-3" />Сгенерировано ИИ</Badge>}
        </div>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] leading-tight">{r.title}</h1>
        <p className="mt-1 text-ink-soft">{r.description}</p>

        {r.allergenWarning.length > 0 && (
          <Notice tone="terra"><AlertTriangle className="mr-1 inline size-4" />Содержит ваши аллергены: {r.allergenWarning.map((a) => ALLERGENS.find((x) => x.code === a)?.title).join(", ")}</Notice>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
          <Card className="p-2.5"><Clock className="mx-auto size-4 text-ink-soft" /><p className="mt-1 font-semibold">{minutes(r.totalMinutes)}</p><p className="text-[11px] text-ink-soft">активно {r.activeMinutes} мин</p></Card>
          <Card className="p-2.5"><Flame className="mx-auto size-4 text-ink-soft" /><p className="mt-1 font-semibold">{r.nutrition.coverage >= 0.8 ? `${r.nutrition.perPortion.kcal} ккал` : "—"}</p><p className="text-[11px] text-ink-soft">на порцию</p></Card>
          <Card className="p-2.5"><ChefHat className="mx-auto size-4 text-ink-soft" /><p className="mt-1 font-semibold">{["", "Лёгкая", "Средняя", "Высокая"][r.difficulty]}</p><p className="text-[11px] text-ink-soft">сложность</p></Card>
        </div>
        {r.nutrition.coverage >= 0.8 && (
          <p className="mt-2 text-center text-xs text-ink-soft">Б {r.nutrition.perPortion.protein} · Ж {r.nutrition.perPortion.fat} · У {r.nutrition.perPortion.carbs} г на порцию{!r.nutrition.isComplete && " · без части ингредиентов"}</p>
        )}

        <Card className="mt-4 p-4">
          <div className="flex items-center justify-between">
            <div><p className="font-semibold">Порции</p><p className="text-xs text-ink-soft">Время и температура не меняются</p></div>
            <Stepper value={s} onChange={setServings} label="Количество порций" />
          </div>
          <div className="mt-3 border-t border-line pt-3 text-sm">
            {r.cost.pricedLines > 0 ? (
              <>
                <div className="flex justify-between"><span>Стоимость использованного</span><span className="font-semibold">{r.cost.isComplete ? "≈" : "от"} {rub(r.cost.usedCost)}</span></div>
                <div className="flex justify-between text-ink-soft"><span>За порцию</span><span>{rub(r.cost.perPortion)}</span></div>
                <div className="flex justify-between text-ink-soft"><span>Докупить целыми упаковками</span><span>{rub(r.cost.purchaseCost)}</span></div>
                <p className="mt-2 text-xs text-ink-soft">
                  <Info className="mr-1 inline size-3" />Примерная стоимость{!r.cost.isComplete && `, нет цен для ${r.cost.unpricedLines} продукт.`}. Источник: {r.cost.sources.map((x) => `${x.source} (${new Date(x.observedOn).toLocaleDateString("ru-RU")})`).join("; ")}. Доставка не учтена.
                </p>
              </>
            ) : <p className="text-ink-soft">Цен на продукты пока нет — стоимость не считаем, чтобы не вводить в заблуждение.</p>}
          </div>
        </Card>

        <SectionTitle action={<span className="text-xs text-ink-soft">есть {r.cost.counts.have} · купить {r.cost.counts.buy}</span>}>Ингредиенты</SectionTitle>
        <Card className="divide-y divide-line">
          {groups.map(([g, list]) => (
            <div key={g} className="px-4 py-1">
              {g && <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">{g}</p>}
              {list.map((i) => (
                <div key={i.ingredientId + i.unit} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className={cn(i.status === "have" && "text-olive")}>{i.status === "have" && <Check className="mr-1 inline size-3.5" />}{i.name}</span>
                    {i.note && <span className="text-xs text-ink-soft"> · {i.note}</span>}
                    {STATUS[i.status].label && <span className={cn("ml-1 text-xs", STATUS[i.status].cls)}>{STATUS[i.status].label}{i.pantryUncertain ? " (кол-во не указано)" : ""}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-ink-soft">{i.display}</span>
                </div>
              ))}
            </div>
          ))}
        </Card>
        {allergenTitles.length > 0 && <p className="mt-2 text-xs text-ink-soft">Аллергены по составу: {allergenTitles.join(", ")}. Возможное наличие следов не проверяется — смотрите упаковку продуктов.</p>}
        {r.equipment.length > 0 && <p className="mt-1 text-xs text-ink-soft">Понадобится: {r.equipment.map((e) => EQUIPMENT.find((x) => x.code === e)?.title.toLowerCase()).join(", ")}</p>}

        <SectionTitle>Приготовление</SectionTitle>
        <ol className="flex flex-col gap-3">
          {r.steps.map((st) => (
            <li key={st.position} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-olive-soft text-sm font-semibold text-olive">{st.position}</span>
              <div className="pt-0.5">
                <p className="leading-relaxed">{st.text}</p>
                <div className="mt-1 flex gap-3 text-xs text-ink-soft">
                  {st.timerSeconds && <span className="inline-flex items-center gap-1"><Timer className="size-3.5" />{minutes(Math.round(st.timerSeconds / 60))}</span>}
                  {st.temperatureC && <span className="inline-flex items-center gap-1"><Thermometer className="size-3.5" />{st.temperatureC} °C</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>

        {(r.tips || r.servingNotes || r.storageNotes) && (
          <Card className="mt-5 space-y-2 p-4 text-sm">
            {r.tips && <p><b>Совет.</b> {r.tips}</p>}
            {r.servingNotes && <p><b>Подача.</b> {r.servingNotes}</p>}
            {r.storageNotes && <p><b>Хранение.</b> {r.storageNotes}</p>}
          </Card>
        )}
        <p className="mt-4 text-xs text-ink-soft">Источник: {r.source}</p>

        <div className="mt-4 flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => shareToTelegram(`${r.title} — рецепт в FoodRoll`, typeof location !== "undefined" ? location.href : undefined)}><Share2 className="size-4" />Поделиться</Button>
          <Button variant="ghost" size="sm" onClick={() => setReport(true)}><Flag className="size-4" />Ошибка в рецепте</Button>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-milk/95 px-4 pt-3 pb-[calc(var(--safe-bottom)+12px)] backdrop-blur">
        <div className="mx-auto flex max-w-lg gap-2">
          <Button variant="outline" size="icon" onClick={() => fav.mutate(!r.isFavorite)} aria-label={r.isFavorite ? "Убрать из избранного" : "В избранное"}>
            <Heart className={cn("size-5", r.isFavorite && "fill-terra text-terra")} />
          </Button>
          <Button variant="outline" onClick={() => toList.mutate()} loading={toList.isPending} disabled={r.cost.counts.buy === 0} className="flex-1">
            <ShoppingBasket className="size-4" />{r.cost.counts.buy === 0 ? "Всё есть" : "В список"}
          </Button>
          <Button asChild className="flex-[1.4]"><Link href={`/cook/${r.slug}?servings=${s}`}><ChefHat className="size-4" />Готовить</Link></Button>
        </div>
      </div>

      <Sheet open={report} onOpenChange={setReport} title="Сообщить об ошибке" description="Неточные пропорции, время, опечатка">
        <textarea value={reportText} onChange={(e) => setReportText(e.target.value)} rows={4} maxLength={2000} className="w-full rounded-2xl border border-line bg-surface p-3 outline-none focus:border-olive" placeholder="Что не так?" />
        <Button block className="mt-3" disabled={reportText.trim().length < 3} loading={sendReport.isPending} onClick={() => sendReport.mutate()}>Отправить</Button>
      </Sheet>
    </article>
  );
}
