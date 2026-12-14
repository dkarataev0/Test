"use client";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Crown, Heart, History, Refrigerator, Settings2, Shield, Trash2, Users } from "lucide-react";
import { applyTheme, useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Badge, Card, Segmented, SectionTitle, Switch } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { MODES } from "@/domain/categories";
import { del, patch } from "@/lib/api";
import { haptic, requestWriteAccess, setHaptics, webApp } from "@/lib/telegram";
import { cn } from "@/lib/utils";

function Row({ href, icon, title, hint }: { href: string; icon: React.ReactNode; title: string; hint?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3.5">
      <span className="text-olive">{icon}</span><span className="flex-1">{title}</span>{hint}<ChevronRight className="size-4 text-ink-soft" />
    </Link>
  );
}

export default function ProfilePage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const s = me.settings;
  const save = useMutation({
    mutationFn: (p: Partial<typeof s>) => patch("/me/settings", p),
    onMutate: (p) => { qc.setQueryData(["me"], { ...me, settings: { ...s, ...p } }); },
    onError: (e) => { toast.error(e); void qc.invalidateQueries({ queryKey: ["me"] }); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  const remove = useMutation({
    mutationFn: () => del("/me"),
    onSuccess: () => { toast.ok("Аккаунт удалён"); setTimeout(() => location.replace("/"), 800); },
    onError: (e) => toast.error(e),
  });

  /** Уведомления только по желанию: просим у Telegram разрешение писать от имени бота. */
  const enableNotify = async (key: "notifyDailyIdea" | "notifyShopping" | "notifyFamily", on: boolean) => {
    if (on && !s.botCanWrite) {
      const ok = webApp() ? await requestWriteAccess() : false;
      if (!ok) { toast.error(new Error(webApp() ? "Без разрешения бот не сможет присылать уведомления" : "Уведомления доступны в Telegram")); return; }
      save.mutate({ [key]: true, botCanWrite: true });
      return;
    }
    save.mutate({ [key]: on });
  };

  return (
    <div className="pt-safe px-4 pb-8">
      <div className="flex items-center gap-3 pt-5">
        <div className="grid size-14 place-items-center rounded-full bg-olive text-xl font-semibold text-olive-ink">{(me.user.firstName || "?")[0]}</div>
        <div><h1 className="text-xl font-semibold">{me.user.firstName || "Профиль"}</h1>
          {me.pro.isPro ? <Badge tone="terra"><Crown className="size-3" />PRO до {new Date(me.pro.proUntil!).toLocaleDateString("ru-RU")}</Badge> : <p className="text-sm text-ink-soft">Бесплатная версия</p>}
        </div>
      </div>

      <Card className="mt-5 divide-y divide-line">
        <Row href="/profile/favorites" icon={<Heart className="size-5" />} title="Избранное" />
        <Row href="/profile/history" icon={<History className="size-5" />} title="История" />
        <Row href="/fridge" icon={<Refrigerator className="size-5" />} title="Мой холодильник" />
        <Row href="/profile/family" icon={<Users className="size-5" />} title="Семья" hint={me.family && <span className="text-sm text-ink-soft">{me.family.members} чел.</span>} />
        <Row href="/profile/preferences" icon={<Settings2 className="size-5" />} title="Предпочтения и аллергии" />
        {me.flags.payments && <Row href="/profile/pro" icon={<Crown className="size-5" />} title="FoodRoll PRO" />}
        {me.user.isAdmin && <Row href="/admin" icon={<Shield className="size-5" />} title="Администрирование" />}
      </Card>

      <SectionTitle>Режимы</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => {
          const on = s.modes.includes(m.code);
          return (
            <button key={m.code} aria-pressed={on} onClick={() => { haptic.select(); save.mutate({ modes: on ? s.modes.filter((x) => x !== m.code) : [...s.modes, m.code] }); }}
              className={cn("rounded-2xl border px-3 py-2 text-left", on ? "border-terra bg-terra-soft" : "border-line bg-surface")}>
              <span className="block text-sm font-medium">{m.title}</span><span className="block text-xs text-ink-soft">{m.hint}</span>
            </button>
          );
        })}
      </div>

      <SectionTitle>Оформление</SectionTitle>
      <Segmented value={s.theme} onChange={(theme) => { applyTheme(theme); save.mutate({ theme }); }} options={[{ value: "system", label: "Как в системе" }, { value: "light", label: "Светлая" }, { value: "dark", label: "Тёмная" }]} />
      <Card className="mt-2 divide-y divide-line px-4">
        <Switch checked={s.haptics} onChange={(v) => { setHaptics(v); save.mutate({ haptics: v }); }} label="Вибрация" />
        <Switch checked={s.sound} onChange={(v) => save.mutate({ sound: v })} label="Звук таймеров" />
      </Card>

      <SectionTitle>Уведомления</SectionTitle>
      <Card className="divide-y divide-line px-4">
        <Switch checked={s.notifyDailyIdea} onChange={(v) => void enableNotify("notifyDailyIdea", v)} label="Идея блюда на день" hint="Раз в день от бота" />
        {s.notifyDailyIdea && !me.notifyTimeSelectable && <p className="py-3 text-sm text-ink-soft">Приходит раз в день, около 17:00 по Москве</p>}
        {s.notifyDailyIdea && me.notifyTimeSelectable && (
          <label className="flex items-center justify-between py-3 text-[15px]">Время
            <input type="time" value={s.notifyDailyTime ?? "17:00"} onChange={(e) => save.mutate({ notifyDailyTime: e.target.value })} className="rounded-xl border border-line bg-surface px-2 py-1" />
          </label>
        )}
        <Switch checked={s.notifyShopping} onChange={(v) => void enableNotify("notifyShopping", v)} label="Напоминания о покупках" />
        {me.family && <Switch checked={s.notifyFamily} onChange={(v) => void enableNotify("notifyFamily", v)} label="Семейные события" />}
      </Card>
      <p className="mt-1 px-1 text-xs text-ink-soft">Все уведомления выключены по умолчанию. Часовой пояс: {s.timezone}.</p>

      <SectionTitle>Данные</SectionTitle>
      <Button variant="danger" block onClick={() => { if (confirm("Удалить аккаунт и все данные FoodRoll? Это действие необратимо.")) remove.mutate(); }} loading={remove.isPending}><Trash2 className="size-4" />Удалить аккаунт и данные</Button>
      <p className="mt-6 text-center text-xs text-ink-soft">FoodRoll · рецепты носят информационный характер; при аллергиях проверяйте состав продуктов.</p>
    </div>
  );
}
