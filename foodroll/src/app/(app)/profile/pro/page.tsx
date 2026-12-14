"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Crown, Star } from "lucide-react";
import { BackLink } from "@/components/back-button";
import { Button } from "@/components/ui/button";
import { Card, Notice, SectionTitle, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { get, post, track } from "@/lib/api";
import { haptic, openInvoice } from "@/lib/telegram";
import { useEffect } from "react";

interface P { enabled: boolean; tariffs: { code: string; title: string; stars: number; periodDays: number; isSubscription: boolean }[]; history: { id: number; tariffCode: string; stars: number; status: string; paidAt: string | null }[]; pro: { isPro: boolean; proUntil: string | null; limits: { menuDays: number; aiPerDay: number; favorites: number } | null } }

const FEATURES = ["Меню на неделю, 2 недели и месяц", "Безлимитное избранное", "Больше распознаваний продуктов по фото и чекам", "Поддержка развития FoodRoll"];

export default function ProPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["payments"], queryFn: () => get<P>("/payments") });
  useEffect(() => { track("paywall_shown"); }, []);
  const buy = useMutation({
    mutationFn: async (tariff: string) => openInvoice((await post<{ url: string }>("/payments", { tariff })).url),
    onSuccess: (status) => {
      if (status === "paid") { haptic.success(); toast.ok("Оплата прошла! PRO активируется в течение минуты."); setTimeout(() => void qc.invalidateQueries(), 2500); }
      else if (status === "failed") toast.error(new Error("Оплата не прошла"));
    },
    onError: (e) => toast.error(e),
  });
  const autorenew = useMutation({ mutationFn: (enabled: boolean) => post("/payments/autorenew", { enabled }), onSuccess: () => { toast.ok("Готово"); void qc.invalidateQueries(); }, onError: (e) => toast.error(e) });
  const d = q.data;
  return (
    <div className="pt-safe px-4 pb-8">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/profile" /><h1 className="text-2xl font-semibold">FoodRoll PRO</h1></div>
      {q.isPending && <Skeleton className="mt-4 h-60" />}
      {d && !d.enabled && <Notice>Оплата пока не подключена.</Notice>}
      {d?.pro.isPro && <Notice tone="olive"><Crown className="mr-1 inline size-4" />PRO активен до {new Date(d.pro.proUntil!).toLocaleDateString("ru-RU")}</Notice>}
      {d && (
        <>
          <Card className="mt-4 p-4">
            {FEATURES.map((f) => <p key={f} className="flex items-center gap-2 py-1 text-sm"><Check className="size-4 text-olive" />{f}</p>)}
            {d.pro.limits && <p className="mt-2 text-xs text-ink-soft">Бесплатно: меню до {d.pro.limits.menuDays} дней, до {d.pro.limits.favorites} избранных рецептов, {d.pro.limits.aiPerDay} распознавания в день.</p>}
          </Card>
          <div className="mt-4 flex flex-col gap-2">
            {d.tariffs.map((t) => (
              <Button key={t.code} variant={t.code === "pro_year" ? "primary" : "outline"} size="lg" disabled={!d.enabled} loading={buy.isPending && buy.variables === t.code} onClick={() => buy.mutate(t.code)} className="justify-between">
                <span>{t.title}{t.isSubscription && <span className="ml-1 text-xs opacity-70">· автопродление</span>}</span>
                <span className="inline-flex items-center gap-1"><Star className="size-4 fill-current" />{t.stars}</span>
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-soft">Оплата Telegram Stars. Месячная подписка продлевается автоматически, её можно отменить в любой момент. 3 и 12 месяцев — разовая оплата без автопродления.</p>
          {d.pro.isPro && <Button variant="ghost" block className="mt-2" onClick={() => autorenew.mutate(false)}>Отключить автопродление</Button>}
          {d.history.length > 0 && (
            <>
              <SectionTitle>История оплат</SectionTitle>
              <Card className="divide-y divide-line">
                {d.history.map((h) => <div key={h.id} className="flex justify-between px-4 py-2.5 text-sm"><span>{h.tariffCode} · {h.paidAt ? new Date(h.paidAt).toLocaleDateString("ru-RU") : ""}</span><span>{h.stars} ⭐ {h.status === "refunded" && "· возврат"}</span></div>)}
              </Card>
            </>
          )}
          <p className="mt-4 text-xs text-ink-soft">Вопросы по оплате: команда /paysupport в боте.</p>
        </>
      )}
    </div>
  );
}
