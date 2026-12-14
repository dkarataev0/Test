"use client";
import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Pause, Play, Plus, Star, Thermometer, Timer, Trash2, X } from "lucide-react";
import { useTelegramBack } from "@/components/back-button";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card, Notice, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { get, patch, post } from "@/lib/api";
import { haptic, webApp } from "@/lib/telegram";
import { cn } from "@/lib/utils";
import type { RecipeDetail } from "@/lib/types";

interface T { id: string; label: string; endsAt: string | null; remainingMs: number; running: boolean }

const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, "0")}`; };

function beep(enabled: boolean) {
  if (!enabled) return;
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.32);
    });
  } catch { /* звук недоступен */ }
}

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const req = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* не поддерживается */ } };
    void req();
    const onVis = () => { if (document.visibilityState === "visible") void req(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); void lock?.release(); };
  }, []);
}

function Cook({ slug }: { slug: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const sp = useSearchParams();
  const servingsParam = Number(sp.get("servings")) || me.preferences.peopleCount;
  useTelegramBack(`/recipes/${slug}`);
  useWakeLock();

  const recipe = useQuery({ queryKey: ["recipe", slug, servingsParam], queryFn: () => get<RecipeDetail>(`/recipes/${slug}?servings=${servingsParam}`) });
  const [session, setSession] = useState<{ id: number; currentStep: number; timers: T[] } | null>(null);
  const [step, setStep] = useState(0);
  const [timers, setTimers] = useState<T[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [done, setDone] = useState(false);
  const fired = useRef(new Set<string>());

  // Старт/восстановление сессии
  useEffect(() => {
    if (!recipe.data) return;
    void post<{ session: { id: number; currentStep: number; timers: T[]; recipeId: number } }>("/cooking", { recipeId: recipe.data.id, servings: servingsParam }).then(({ session: s }) => {
      setSession(s); setStep(Math.min(s.currentStep, recipe.data!.steps.length - 1)); setTimers(s.timers ?? []);
      for (const t of s.timers ?? []) if (t.endsAt && new Date(t.endsAt).getTime() < Date.now()) fired.current.add(t.id);
      void qc.invalidateQueries({ queryKey: ["me"] });
    }).catch((e) => toast.error(e));
    webApp()?.enableClosingConfirmation?.();
    return () => webApp()?.disableClosingConfirmation?.();
  }, [recipe.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Тик таймеров
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);
  useEffect(() => {
    for (const t of timers) {
      if (t.running && t.endsAt && new Date(t.endsAt).getTime() <= now && !fired.current.has(t.id)) {
        fired.current.add(t.id); beep(me.settings.sound); haptic.success();
        toast.ok(`Таймер «${t.label}» готов`);
        if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification("FoodRoll", { body: `Таймер «${t.label}» готов` });
      }
    }
  }, [now, timers, me.settings.sound, toast]);

  const persist = useCallback((p: { currentStep?: number; timers?: T[] }) => {
    if (session) void patch(`/cooking/${session.id}`, p).catch(() => {});
  }, [session]);

  const go = (n: number) => { haptic.select(); setStep(n); persist({ currentStep: n }); };
  const updateTimers = (next: T[]) => { setTimers(next); persist({ timers: next }); };
  const addTimer = (label: string, seconds: number) => {
    const id = `${Date.now()}`;
    updateTimers([...timers, { id, label, endsAt: new Date(Date.now() + seconds * 1000).toISOString(), remainingMs: seconds * 1000, running: true }]);
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
  };
  const remaining = (t: T) => (t.running && t.endsAt ? new Date(t.endsAt).getTime() - now : t.remainingMs);
  const toggle = (t: T) => updateTimers(timers.map((x) => x.id !== t.id ? x : x.running
    ? { ...x, running: false, remainingMs: Math.max(0, remaining(x)), endsAt: null }
    : { ...x, running: true, endsAt: new Date(Date.now() + x.remainingMs).toISOString() }));

  if (recipe.isPending) return <div className="p-4"><Skeleton className="h-96" /></div>;
  if (!recipe.data) return <Notice>Рецепт не найден</Notice>;
  const r = recipe.data;
  const st = r.steps[step]!;
  const last = step === r.steps.length - 1;

  if (done && session) return <Finish r={r} sessionId={session.id} onClose={() => router.replace(`/recipes/${slug}`)} />;

  return (
    <div className="flex min-h-dvh flex-col pt-safe">
      <header className="flex items-center gap-3 px-4 pt-3">
        <button className="grid size-10 place-items-center rounded-full bg-surface" onClick={() => router.push(`/recipes/${slug}`)} aria-label="Выйти из режима готовки"><X className="size-5" /></button>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{r.title}</p><p className="text-xs text-ink-soft">{r.servings} порц. · шаг {step + 1} из {r.steps.length}</p></div>
      </header>
      <div className="mx-4 mt-3 flex gap-1" aria-hidden>{r.steps.map((_, i) => <span key={i} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-olive" : "bg-line")} />)}</div>

      <section className="flex-1 px-5 pt-8" aria-live="polite">
        <p className="text-sm font-semibold text-olive">Шаг {st.position}</p>
        <p className="mt-2 text-[22px] leading-snug">{st.text}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {st.temperatureC && <span className="inline-flex items-center gap-1 rounded-full bg-terra-soft px-3 py-1.5 text-sm text-terra"><Thermometer className="size-4" />{st.temperatureC} °C</span>}
          {st.timerSeconds && (
            <Button variant="soft" onClick={() => addTimer(`Шаг ${st.position}`, st.timerSeconds!)}><Timer className="size-4" />Таймер {Math.round(st.timerSeconds / 60)} мин</Button>
          )}
          <Button variant="ghost" onClick={() => addTimer(`Свой таймер`, 5 * 60)}><Plus className="size-4" />5 мин</Button>
        </div>
        {step === 0 && (
          <Card className="mt-6 p-3 text-sm">
            <p className="mb-1 font-semibold">Подготовьте</p>
            <p className="text-ink-soft">{r.ingredients.filter((i) => i.status !== "staple").map((i) => `${i.name} — ${i.display}`).join(", ")}</p>
          </Card>
        )}
      </section>

      {timers.length > 0 && (
        <div className="mx-4 mb-3 flex flex-col gap-2">
          {timers.map((t) => {
            const left = remaining(t);
            const over = left <= 0;
            return (
              <div key={t.id} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2", over ? "bg-terra text-white" : "bg-surface border border-line")}>
                <Timer className="size-4" /><span className="flex-1 text-sm">{t.label}</span>
                <span className="font-mono text-lg tabular-nums">{over ? "Готово" : fmt(left)}</span>
                {!over && <button onClick={() => toggle(t)} aria-label={t.running ? "Пауза" : "Продолжить"} className="grid size-8 place-items-center">{t.running ? <Pause className="size-4" /> : <Play className="size-4" />}</button>}
                <button onClick={() => updateTimers(timers.filter((x) => x.id !== t.id))} aria-label="Удалить таймер" className="grid size-8 place-items-center"><Trash2 className="size-4" /></button>
              </div>
            );
          })}
        </div>
      )}

      <footer className="grid grid-cols-[auto_1fr] gap-2 px-4 pb-[calc(var(--safe-bottom)+16px)]">
        <Button variant="outline" size="lg" disabled={step === 0} onClick={() => go(step - 1)} aria-label="Предыдущий шаг"><ChevronLeft className="size-5" /></Button>
        {last
          ? <Button size="lg" onClick={() => setDone(true)}><Check className="size-5" />Готово!</Button>
          : <Button size="lg" onClick={() => go(step + 1)}>Дальше<ChevronRight className="size-5" /></Button>}
      </footer>
    </div>
  );
}

/** Завершение: оценка, подтверждение списания продуктов (только отмеченное), добавление закончившегося в список. */
function Finish({ r, sessionId, onClose }: { r: RecipeDetail; sessionId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [rating, setRating] = useState<number | null>(null);
  const usable = r.ingredients.filter((i) => (i.status === "have" || i.status === "partial") && !i.isOptional);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const finish = useMutation({
    mutationFn: async () => {
      await post(`/cooking/${sessionId}/finish`, { rating });
      if (selected.size > 0) {
        const items = usable.filter((i) => selected.has(i.ingredientId)).map((i) => ({ ingredientId: i.ingredientId, amount: i.unit === "g" || i.unit === "ml" || i.unit === "pcs" ? i.amount : null }));
        await post("/pantry/consume", { recipeId: r.id, items });
      }
    },
    onSuccess: () => { haptic.success(); void qc.invalidateQueries(); toast.ok("Приятного аппетита!"); onClose(); },
    onError: (e) => toast.error(e),
  });
  return (
    <div className="pt-safe px-4 pb-10">
      <div className="pt-10 text-center"><div className="text-5xl" aria-hidden>🎉</div><h1 className="mt-3 text-2xl font-semibold">Готово!</h1><p className="text-ink-soft">{r.title}</p></div>
      <Card className="mt-6 p-4">
        <p className="font-semibold">Как получилось?</p>
        <div className="mt-2 flex justify-center gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => { haptic.select(); setRating(n); }} aria-label={`${n} из 5`}><Star className={cn("size-9", rating && n <= rating ? "fill-terra text-terra" : "text-line")} /></button>
          ))}
        </div>
      </Card>
      {usable.length > 0 && (
        <Card className="mt-4 p-4">
          <p className="font-semibold">Списать из холодильника?</p>
          <p className="text-xs text-ink-soft">Отметьте, что действительно использовали. Без отметки ничего не спишем.</p>
          <div className="mt-2 divide-y divide-line">
            {usable.map((i) => (
              <label key={i.ingredientId} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-[var(--color-olive)]" checked={selected.has(i.ingredientId)}
                  onChange={(e) => { const s = new Set(selected); if (e.target.checked) s.add(i.ingredientId); else s.delete(i.ingredientId); setSelected(s); }} />{i.name}</span>
                <span className="text-sm text-ink-soft">{i.display}</span>
              </label>
            ))}
          </div>
          <button className="mt-1 text-sm text-olive" onClick={() => setSelected(new Set(usable.map((i) => i.ingredientId)))}>Отметить всё</button>
        </Card>
      )}
      <Button block size="lg" className="mt-6" onClick={() => finish.mutate()} loading={finish.isPending}>Завершить</Button>
    </div>
  );
}

export default function CookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Suspense><Cook slug={slug} /></Suspense>;
}
