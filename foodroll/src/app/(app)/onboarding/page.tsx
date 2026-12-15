"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMe } from "@/components/providers";
import { Wordmark } from "@/components/brand";
import { PreferencesForm, type Prefs } from "@/components/preferences-form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { post } from "@/lib/api";
import { haptic } from "@/lib/telegram";

const TITLES = ["Знакомство", "Ограничения", "Привычки"];

export default function Onboarding() {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [prefs, setPrefs] = useState<Prefs>(me.preferences);
  const save = useMutation({
    mutationFn: (p: Prefs) => post("/me/onboarding", p),
    onSuccess: async () => { haptic.success(); await qc.invalidateQueries({ queryKey: ["me"] }); router.replace("/"); },
    onError: (e) => toast.error(e),
  });
  return (
    <div className="flex min-h-dvh flex-col pt-safe px-4">
      <div className="flex items-center justify-between pt-4">
        <div className="flex gap-1.5" aria-label={`Шаг ${step} из 3`}>{[1, 2, 3].map((n) => <span key={n} className={`h-1.5 w-8 rounded-full ${n <= step ? "bg-olive" : "bg-line"}`} />)}</div>
        <button className="text-sm text-ink-soft" onClick={() => save.mutate(prefs)}>Пропустить</button>
      </div>
      {step === 1 ? (
        <div className="brand-panel relative mt-4 overflow-hidden rounded-[28px] px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/hero-pasta.webp" alt="" aria-hidden className="pointer-events-none absolute -right-12 top-0 h-full w-auto max-w-none opacity-90 [mask-image:linear-gradient(to_right,transparent,black_35%)]" />
          <div className="relative max-w-[70%]">
            <Wordmark size="sm" className="items-start" />
            <h1 className="mt-3 font-display text-[28px] leading-[1.1]">Привет! Я&nbsp;Food<span className="text-[var(--color-flame)]">Roll</span></h1>
            <p className="mt-3 inline-block rounded-full bg-flame px-3 py-1.5 text-[13px] font-bold glow-flame">Подберу, что приготовить сегодня</p>
          </div>
        </div>
      ) : <h1 className="mt-6 font-display text-[28px] leading-tight">{TITLES[step - 1]}</h1>}
      <p className="mt-3 text-sm text-ink-soft">Все вопросы необязательные — займёт меньше минуты.</p>
      <div className="flex-1 pb-6"><PreferencesForm value={prefs} onChange={setPrefs} steps={step} /></div>
      <div className="sticky bottom-0 grid grid-cols-[auto_1fr] gap-2 bg-milk py-3 pb-[calc(var(--safe-bottom)+12px)]">
        <Button variant="outline" size="lg" disabled={step === 1} onClick={() => setStep((step - 1) as 1 | 2)}>Назад</Button>
        {step < 3
          ? <Button size="lg" onClick={() => { haptic.tap(); setStep((step + 1) as 2 | 3); }}>Дальше</Button>
          : <Button size="lg" loading={save.isPending} onClick={() => save.mutate(prefs)}>Готово</Button>}
      </div>
    </div>
  );
}
