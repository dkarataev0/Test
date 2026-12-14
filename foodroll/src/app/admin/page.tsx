"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, RefreshCw, Upload } from "lucide-react";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input, Notice, Skeleton, Switch } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { get, patch, post, api } from "@/lib/api";
import { cn, rub } from "@/lib/utils";

const TABS = [["stats", "Обзор"], ["recipes", "Рецепты"], ["prices", "Цены"], ["integrations", "Магазины"], ["tariffs", "Тарифы"], ["payments", "Платежи"], ["flags", "Флаги"], ["reports", "Обращения"], ["ai", "ИИ"]] as const;
type Tab = (typeof TABS)[number][0];

export default function Admin() {
  const me = useMe();
  const [tab, setTab] = useState<Tab>("stats");
  if (!me.user.isAdmin && !me.demo) return <Notice>Нет доступа</Notice>;
  return (
    <div className="mx-auto max-w-5xl px-4 pb-10 pt-safe">
      <div className="flex items-center gap-3 pt-4"><Link href="/profile" className="grid size-10 place-items-center rounded-full bg-surface" aria-label="Назад"><ArrowLeft className="size-5" /></Link><h1 className="text-2xl font-semibold">Администрирование</h1></div>
      <div className="-mx-4 mt-4 flex gap-1 overflow-x-auto px-4 scrollbar-none">
        {TABS.map(([k, t]) => <button key={k} onClick={() => setTab(k)} className={cn("shrink-0 rounded-xl px-3 py-2 text-sm", tab === k ? "bg-olive text-olive-ink" : "bg-surface")}>{t}</button>)}
      </div>
      <div className="mt-4">
        {tab === "stats" && <Stats />}
        {tab === "recipes" && <Recipes />}
        {tab === "prices" && <Prices />}
        {tab === "integrations" && <Integrations />}
        {tab === "tariffs" && <Tariffs />}
        {tab === "payments" && <Payments />}
        {tab === "flags" && <Flags />}
        {tab === "reports" && <Reports />}
        {tab === "ai" && <Ai />}
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return <Card className="p-3"><p className="text-xs text-ink-soft">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>{hint && <p className="text-[11px] text-ink-soft">{hint}</p>}</Card>;
}

interface StatsT { active: { dau: number; wau: number; mau: number; total: number; onboarded: number }; retention: { day: number; cohort: number; returned: number }[]; funnel: { name: string; users: number }[]; topRecipes: { title: string; opened: number; cooked: number }[]; rejections: { reason: string; n: number }[]; stores: { store_code: string; kind: string; n: number }[]; payments: { paid: number; stars: number; refunded: number; active_pro: number }; ai: { requests: number; errors: number; costUsd: number } }
const FUNNEL = ["app_open", "recommend_shown", "recipe_opened", "cook_started", "cook_finished", "list_added", "store_opened"];
const FUNNEL_T: Record<string, string> = { app_open: "Открыли", recommend_shown: "Подбор", recipe_opened: "Рецепт", cook_started: "Начали готовить", cook_finished: "Приготовили", list_added: "Список", store_opened: "Переход в магазин" };

function Stats() {
  const q = useQuery({ queryKey: ["admin", "stats"], queryFn: () => get<StatsT>("/admin/stats") });
  const d = q.data;
  if (!d) return <Skeleton className="h-60" />;
  const top = Math.max(1, ...d.funnel.map((f) => f.users));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="DAU" value={d.active.dau} /><Kpi label="WAU" value={d.active.wau} /><Kpi label="MAU" value={d.active.mau} /><Kpi label="Всего" value={d.active.total} hint={`прошли онбординг: ${d.active.onboarded}`} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[1, 7, 30].map((n) => { const r = d.retention.find((x) => x.day === n); return <Kpi key={n} label={`D${n}`} value={r && r.cohort ? `${Math.round((r.returned / r.cohort) * 100)}%` : "—"} hint={r ? `${r.returned} из ${r.cohort}` : "нет когорты"} />; })}
      </div>
      <Card className="p-4">
        <p className="font-semibold">Воронка за 30 дней (уникальные пользователи)</p>
        {FUNNEL.map((k) => { const u = d.funnel.find((f) => f.name === k)?.users ?? 0; return (
          <div key={k} className="mt-2"><div className="flex justify-between text-sm"><span>{FUNNEL_T[k]}</span><span className="tabular-nums">{u}</span></div><div className="mt-1 h-2 rounded-full bg-cream"><div className="h-2 rounded-full bg-olive" style={{ width: `${(u / top) * 100}%` }} /></div></div>
        ); })}
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4"><p className="font-semibold">Популярные рецепты</p>{d.topRecipes.map((r) => <p key={r.title} className="mt-1 flex justify-between text-sm"><span>{r.title}</span><span className="text-ink-soft">{r.cooked} приг. · {r.opened} откр.</span></p>)}{!d.topRecipes.length && <p className="text-sm text-ink-soft">Нет данных</p>}</Card>
        <Card className="p-4"><p className="font-semibold">Причины отказов</p>{d.rejections.map((r) => <p key={r.reason} className="mt-1 flex justify-between text-sm"><span>{r.reason}</span><span>{r.n}</span></p>)}{!d.rejections.length && <p className="text-sm text-ink-soft">Нет данных</p>}</Card>
        <Card className="p-4"><p className="font-semibold">Переходы в магазины</p><p className="text-xs text-ink-soft">Это клики и созданные ссылки, а не заказы</p>{d.stores.map((s) => <p key={s.store_code + s.kind} className="mt-1 flex justify-between text-sm"><span>{s.store_code} · {s.kind}</span><span>{s.n}</span></p>)}</Card>
        <Card className="p-4"><p className="font-semibold">Монетизация (30 дней)</p><p className="mt-1 text-sm">Оплат: {d.payments.paid} · {d.payments.stars} ⭐ · возвратов: {d.payments.refunded}</p><p className="text-sm">Активных PRO: {d.payments.active_pro}</p><p className="mt-2 text-sm">ИИ в этом месяце: {d.ai.requests} запросов, ошибок {d.ai.errors}, ${d.ai.costUsd.toFixed(2)}</p></Card>
      </div>
    </div>
  );
}

function Recipes() {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<string>("");
  const [qq, setQq] = useState("");
  const [json, setJson] = useState("");
  const q = useQuery({ queryKey: ["admin", "recipes", status, qq], queryFn: () => get<{ id: number; slug: string; title: string; category_code: string; status: string; source: string; is_ai_generated: boolean; images: number }[]>(`/admin/recipes?q=${encodeURIComponent(qq)}${status ? `&status=${status}` : ""}`) });
  const setSt = useMutation({ mutationFn: (p: { id: number; status: string }) => patch(`/admin/recipes/${p.id}`, { status: p.status }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "recipes"] }), onError: (e) => toast.error(e) });
  const imp = useMutation({
    mutationFn: () => { const parsed = JSON.parse(json) as unknown; return post<{ ids: number[] }>("/admin/recipes", { recipes: Array.isArray(parsed) ? parsed : [parsed] }); },
    onSuccess: (r) => { toast.ok(`Импортировано в черновики: ${r.ids.length}`); setJson(""); void qc.invalidateQueries({ queryKey: ["admin", "recipes"] }); },
    onError: (e) => toast.error(e),
  });
  const exportOne = async (id: number) => { const r = await get(`/admin/recipes/${id}`); setJson(JSON.stringify(r, null, 2)); };
  return (
    <div className="space-y-3">
      <div className="flex gap-2"><Input value={qq} onChange={(e) => setQq(e.target.value)} placeholder="Поиск" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-11 rounded-2xl border border-line bg-surface px-2"><option value="">Все</option><option value="draft">Черновики</option><option value="review">На проверке</option><option value="published">Опубликованные</option><option value="archived">Архив</option></select>
      </div>
      <Card className="divide-y divide-line">
        {q.isPending && <Skeleton className="h-40" />}
        {q.data?.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1"><b>{r.title}</b> <span className="text-ink-soft">· {r.category_code} · фото: {r.images}</span>{r.is_ai_generated && <Badge tone="terra" className="ml-1">ИИ</Badge>}</span>
            <Badge tone={r.status === "published" ? "olive" : r.status === "draft" ? "warn" : "neutral"}>{r.status}</Badge>
            <select value={r.status} onChange={(e) => setSt.mutate({ id: r.id, status: e.target.value })} className="rounded-lg border border-line bg-surface px-1 py-1 text-xs" aria-label="Статус">
              {["draft", "review", "published", "archived"].map((s) => <option key={s}>{s}</option>)}
            </select>
            <button onClick={() => exportOne(r.id)} className="text-ink-soft" aria-label="Экспорт JSON"><Download className="size-4" /></button>
            <PhotoUpload recipeId={r.id} />
          </div>
        ))}
      </Card>
      <Card className="p-3">
        <p className="font-semibold">Импорт / редактирование (JSON)</p>
        <p className="text-xs text-ink-soft">Один рецепт или массив. Ингредиенты должны быть в справочнике. Всё сохраняется в черновики — публикуйте после проверки.</p>
        <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={10} className="mt-2 w-full rounded-xl border border-line bg-surface p-2 font-mono text-xs" placeholder='{"slug":"...","title":"...","category":"dinner", ...}' />
        <Button className="mt-2" disabled={!json.trim()} loading={imp.isPending} onClick={() => imp.mutate()}><Upload className="size-4" />Сохранить в черновики</Button>
      </Card>
    </div>
  );
}

function PhotoUpload({ recipeId }: { recipeId: number }) {
  const toast = useToast();
  return (
    <label className="cursor-pointer text-xs text-olive underline">фото
      <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        const license = prompt("Автор и лицензия фото (обязательно):"); if (!license) return;
        const fd = new FormData(); fd.set("recipeId", String(recipeId)); fd.set("license", license); fd.set("file", f);
        const { initData } = await import("@/lib/telegram");
        const res = await fetch("/api/admin/images", { method: "POST", body: fd, headers: { authorization: initData() ? `tma ${initData()}` : "demo" } });
        const j = await res.json(); if (res.ok) toast.ok("Фото загружено"); else toast.error(new Error(j.error));
      }} />
    </label>
  );
}

function Prices() {
  const qc = useQueryClient();
  const toast = useToast();
  const [csv, setCsv] = useState("");
  const q = useQuery({ queryKey: ["admin", "prices"], queryFn: () => get<{ id: number; ingredient: string; package_amount: number; package_unit: string; price_kopecks: number; source: string; is_demo: boolean; observed_on: string }[]>("/admin/prices") });
  const save = useMutation({ mutationFn: () => post<{ saved: number }>("/admin/prices", { csv }), onSuccess: (r) => { toast.ok(`Сохранено: ${r.saved}`); setCsv(""); void qc.invalidateQueries({ queryKey: ["admin", "prices"] }); }, onError: (e) => toast.error(e) });
  const dropDemo = useMutation({ mutationFn: () => api("/admin/prices?demo=1", { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "prices"] }) });
  const demo = q.data?.filter((p) => p.is_demo).length ?? 0;
  return (
    <div className="space-y-3">
      {demo > 0 && <Notice>В базе {demo} демо-цен. Они помечаются в приложении и используются, только если нет проверенной цены. <button className="underline" onClick={() => { if (confirm("Удалить все демо-цены?")) dropDemo.mutate(); }}>Удалить демо-цены</button></Notice>}
      <Card className="p-3">
        <p className="font-semibold">Импорт цен (CSV)</p>
        <p className="text-xs text-ink-soft">ingredient;package_amount;package_unit;price_rub;source;observed_on[;region]. Единица — базовая единица продукта (g/ml/pcs). Источник и дата обязательны.</p>
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} className="mt-2 w-full rounded-xl border border-line bg-surface p-2 font-mono text-xs" placeholder="Молоко 2,5%;900;ml;92.99;Мониторинг сайта X;2026-12-10" />
        <Button className="mt-2" disabled={!csv.trim()} loading={save.isPending} onClick={() => save.mutate()}>Загрузить</Button>
      </Card>
      <Card className="max-h-[60dvh] divide-y divide-line overflow-y-auto text-sm">
        {q.data?.map((p) => <div key={p.id} className="flex gap-2 px-3 py-1.5"><span className="flex-1">{p.ingredient} · {p.package_amount} {p.package_unit}</span><span className="tabular-nums">{rub(p.price_kopecks)}</span><span className="w-40 truncate text-xs text-ink-soft">{p.is_demo ? "ДЕМО" : p.source} · {p.observed_on.slice(0, 10)}</span></div>)}
      </Card>
    </div>
  );
}

function Integrations() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin", "integrations"], queryFn: () => get<{ store_code: string; title: string; adapter: string; status: string; capabilities: string[]; last_checked_at: string | null; last_error: string | null; notes: string | null }[]>("/admin/integrations") });
  const check = useMutation({ mutationFn: (store: string) => post<{ result: { ok: boolean; message: string } }>("/admin/integrations", { store }), onSuccess: (r) => { (r.result.ok ? toast.ok : (m: string) => toast.error(new Error(m)))(r.result.message); void qc.invalidateQueries({ queryKey: ["admin", "integrations"] }); } });
  return (
    <div className="space-y-2">
      <Notice tone="olive">Корзина магазина включается для пользователей только при статусе verified (успешная проверка реального сервера) и включённом флаге store_код.</Notice>
      {q.data?.map((i) => (
        <Card key={i.store_code} className="p-3 text-sm">
          <div className="flex items-center justify-between gap-2"><b>{i.title}</b><Badge tone={i.status === "verified" ? "olive" : i.status === "failing" ? "terra" : "neutral"}>{i.status}</Badge></div>
          <p className="text-xs text-ink-soft">{i.adapter} · возможности: {i.capabilities.join(", ") || "—"}{i.last_checked_at && ` · проверено ${new Date(i.last_checked_at).toLocaleString("ru-RU")}`}</p>
          {i.notes && <p className="mt-1 text-xs">{i.notes}</p>}
          {i.last_error && <p className="mt-1 text-xs text-terra">{i.last_error}</p>}
          <Button size="sm" variant="outline" className="mt-2" onClick={() => check.mutate(i.store_code)} loading={check.isPending && check.variables === i.store_code}><RefreshCw className="size-4" />Проверить</Button>
        </Card>
      ))}
    </div>
  );
}

function Tariffs() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin", "tariffs"], queryFn: () => get<{ code: string; title: string; stars: number; period_days: number; is_subscription: boolean; is_active: boolean }[]>("/admin/tariffs") });
  const save = useMutation({ mutationFn: (p: { code: string; stars?: number; isActive?: boolean }) => patch("/admin/tariffs", p), onSuccess: () => { toast.ok("Сохранено"); void qc.invalidateQueries({ queryKey: ["admin", "tariffs"] }); }, onError: (e) => toast.error(e) });
  return (
    <Card className="divide-y divide-line">
      {q.data?.map((t) => (
        <div key={t.code} className="flex flex-wrap items-center gap-3 px-3 py-2">
          <span className="flex-1">{t.title} <span className="text-xs text-ink-soft">{t.period_days} дн.{t.is_subscription && " · подписка"}</span></span>
          <input type="number" defaultValue={t.stars} min={1} className="w-24 rounded-lg border border-line bg-surface px-2 py-1" onBlur={(e) => { const v = Number(e.target.value); if (v !== t.stars && v > 0) save.mutate({ code: t.code, stars: v }); }} aria-label="Звёзды" />
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={t.is_active} onChange={(e) => save.mutate({ code: t.code, isActive: e.target.checked })} />активен</label>
        </div>
      ))}
    </Card>
  );
}

function Payments() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin", "payments"], queryFn: () => get<{ id: number; user: string; tariff_code: string; stars: number; status: string; paid_at: string | null; created_at: string }[]>("/admin/payments") });
  const refund = useMutation({ mutationFn: (paymentId: number) => post("/admin/payments", { paymentId }), onSuccess: () => { toast.ok("Возврат выполнен"); void qc.invalidateQueries({ queryKey: ["admin", "payments"] }); }, onError: (e) => toast.error(e) });
  return (
    <Card className="divide-y divide-line text-sm">
      {q.data?.length === 0 && <p className="p-3 text-ink-soft">Платежей нет</p>}
      {q.data?.map((p) => (
        <div key={p.id} className="flex items-center gap-2 px-3 py-2">
          <span className="flex-1">#{p.id} · {p.user} · {p.tariff_code} · {new Date(p.created_at).toLocaleDateString("ru-RU")}</span><span>{p.stars} ⭐</span><Badge>{p.status}</Badge>
          {p.status === "paid" && <Button size="sm" variant="danger" onClick={() => { if (confirm("Вернуть Stars и отозвать доступ?")) refund.mutate(p.id); }}>Возврат</Button>}
        </div>
      ))}
    </Card>
  );
}

function Flags() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "flags"], queryFn: () => get<{ key: string; enabled: boolean; description: string }[]>("/admin/flags") });
  const set = useMutation({ mutationFn: (p: { key: string; enabled: boolean }) => patch("/admin/flags", p), onSuccess: () => { void qc.invalidateQueries(); } });
  return <Card className="divide-y divide-line px-3">{q.data?.map((f) => <Switch key={f.key} checked={f.enabled} onChange={(enabled) => set.mutate({ key: f.key, enabled })} label={f.key} hint={f.description} />)}</Card>;
}

function Reports() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "reports"], queryFn: () => get<{ id: number; kind: string; message: string; status: string; recipe: string | null; created_at: string }[]>("/admin/reports") });
  const set = useMutation({ mutationFn: (p: { id: number; status: string }) => patch("/admin/reports", p), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "reports"] }) });
  return (
    <Card className="divide-y divide-line text-sm">
      {q.data?.length === 0 && <p className="p-3 text-ink-soft">Обращений нет</p>}
      {q.data?.map((r) => (
        <div key={r.id} className="px-3 py-2">
          <div className="flex justify-between gap-2"><b>{r.kind}{r.recipe && ` · ${r.recipe}`}</b><Badge tone={r.status === "open" ? "warn" : "neutral"}>{r.status}</Badge></div>
          <p className="mt-1 whitespace-pre-wrap">{r.message}</p>
          <div className="mt-1 flex gap-2 text-xs"><button className="underline" onClick={() => set.mutate({ id: r.id, status: "resolved" })}>Решено</button><button className="underline" onClick={() => set.mutate({ id: r.id, status: "rejected" })}>Отклонить</button></div>
        </div>
      ))}
    </Card>
  );
}

function Ai() {
  const q = useQuery({ queryKey: ["admin", "ai"], queryFn: () => get<{ configured: boolean; model: string; monthlyBudgetUsd: number; usage: { day: string; feature: string; requests: number; errors: number; cost_micro_usd: number }[] }>("/admin/ai") });
  const d = q.data;
  if (!d) return <Skeleton className="h-40" />;
  return (
    <div className="space-y-2">
      <Notice tone={d.configured ? "olive" : "warn"}>{d.configured ? `Провайдер настроен: ${d.model}. Бюджет: $${d.monthlyBudgetUsd}/мес.` : "OPENAI_API_KEY не задан — ИИ-функции выключены, приложение работает без них."}</Notice>
      <Card className="divide-y divide-line text-sm">
        {d.usage.length === 0 && <p className="p-3 text-ink-soft">Запросов не было</p>}
        {d.usage.map((u, i) => <div key={i} className="flex justify-between px-3 py-1.5"><span>{new Date(u.day).toLocaleDateString("ru-RU")} · {u.feature}</span><span>{u.requests} ({u.errors} ош.) · ${(Number(u.cost_micro_usd) / 1e6).toFixed(3)}</span></div>)}
      </Card>
    </div>
  );
}
