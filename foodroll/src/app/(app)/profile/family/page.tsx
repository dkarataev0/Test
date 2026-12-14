"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Heart, LogOut, Share2, ThumbsDown, Trash2, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { BackLink } from "@/components/back-button";
import { useMe } from "@/components/providers";
import { FoodArt } from "@/components/food-art";
import { type Card as RecipeCardT } from "@/components/recipe-card";
import { Button } from "@/components/ui/button";
import { Badge, Card, Empty, Input, Notice, SectionTitle, Switch } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { ALLERGENS } from "@/domain/categories";
import { del, get, patch, post } from "@/lib/api";
import { haptic, shareToTelegram } from "@/lib/telegram";
import { cn, minutes, todayIso } from "@/lib/utils";

interface Family { id: number; name: string; ownerId: number; isOwner: boolean; members: { userId: number; firstName: string; role: string; sharePreferences: boolean; allergens: string[] | null }[] }

function FamilyInner() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const sp = useSearchParams();
  const join = sp.get("join");
  const [name, setName] = useState("Наша семья");
  const q = useQuery({ queryKey: ["family"], queryFn: () => get<{ family: Family | null }>("/family") });
  const refresh = () => { void qc.invalidateQueries(); };
  const create = useMutation({ mutationFn: () => post("/family", { name }), onSuccess: () => { haptic.success(); refresh(); }, onError: (e) => toast.error(e) });
  const joinM = useMutation({ mutationFn: (token: string) => post("/family/join", { token }), onSuccess: () => { haptic.success(); toast.ok("Вы в семье!"); refresh(); }, onError: (e) => toast.error(e) });
  const leave = useMutation({ mutationFn: () => del("/family"), onSuccess: refresh, onError: (e) => toast.error(e) });
  const kick = useMutation({ mutationFn: (id: number) => del(`/family/members/${id}`), onSuccess: refresh, onError: (e) => toast.error(e) });
  const privacy = useMutation({ mutationFn: (share: boolean) => patch("/family/privacy", { share }), onSuccess: refresh });
  const invite = useMutation({
    mutationFn: () => post<{ link: string }>("/family/invite"),
    onSuccess: ({ link }) => shareToTelegram("Присоединяйся к нашей семье в FoodRoll — общий холодильник, меню и список покупок", link),
    onError: (e) => toast.error(e),
  });
  const joined = useRef(false);
  useEffect(() => { if (join && q.data && !q.data.family && !joined.current) { joined.current = true; joinM.mutate(join); } }, [join, q.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const f = q.data?.family;
  const mine = f?.members.find((m) => m.userId === me.user.id);
  return (
    <div className="pt-safe px-4 pb-8">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/profile" /><h1 className="text-2xl font-semibold">Семья</h1></div>
      {join && f && <Notice tone="olive">Вы уже состоите в семье «{f.name}».</Notice>}
      {q.isSuccess && !f && (
        <>
          <Empty icon={<Users />} title="Готовьте вместе" text="Общий холодильник, меню и список покупок. Голосуйте, что приготовить, — FoodRoll учтёт аллергии всех." />
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Название семьи" />
          <Button block className="mt-2" onClick={() => create.mutate()} loading={create.isPending}>Создать семью</Button>
          <p className="mt-2 text-center text-xs text-ink-soft">Ваши холодильник, список и меню станут общими.</p>
        </>
      )}
      {f && (
        <>
          <p className="mt-1 text-sm text-ink-soft">{f.name}</p>
          <Card className="mt-4 divide-y divide-line">
            {f.members.map((m) => (
              <div key={m.userId} className="flex items-center gap-3 px-4 py-3">
                <div className="grid size-9 place-items-center rounded-full bg-olive-soft font-semibold text-olive">{m.firstName[0] ?? "?"}</div>
                <div className="flex-1">
                  <p className="font-medium">{m.firstName || "Участник"} {m.role === "owner" && <Crown className="inline size-3.5 text-terra" />}</p>
                  <p className="text-xs text-ink-soft">{m.allergens === null ? "предпочтения скрыты" : m.allergens.length ? `аллергии: ${m.allergens.map((a) => ALLERGENS.find((x) => x.code === a)?.title).join(", ")}` : "без аллергий"}</p>
                </div>
                {f.isOwner && m.userId !== me.user.id && <button onClick={() => { if (confirm(`Удалить ${m.firstName} из семьи?`)) kick.mutate(m.userId); }} className="grid size-8 place-items-center text-ink-soft" aria-label="Удалить участника"><Trash2 className="size-4" /></button>}
              </div>
            ))}
          </Card>
          <Button variant="soft" block className="mt-3" onClick={() => invite.mutate()} loading={invite.isPending}><UserPlus className="size-4" />Пригласить</Button>
          {mine && <Card className="mt-3 px-4"><Switch checked={mine.sharePreferences} onChange={(v) => privacy.mutate(v)} label="Показывать семье мои аллергии" hint="Ограничения учитываются в подборе в любом случае" /></Card>}

          <SectionTitle>Что будем есть?</SectionTitle>
          <Vote />
          <Button variant="ghost" block className="mt-6 text-danger" onClick={() => { if (confirm(f.isOwner && f.members.length === 1 ? "Удалить семью?" : "Выйти из семьи?")) leave.mutate(); }}><LogOut className="size-4" />{f.isOwner && f.members.length === 1 ? "Удалить семью" : "Выйти из семьи"}</Button>
        </>
      )}
    </div>
  );
}

function Vote() {
  const me = useMe();
  const qc = useQueryClient();
  const date = todayIso(me.settings.timezone);
  const q = useQuery({ queryKey: ["votes", date], queryFn: () => get<{ cards: (RecipeCardT & { myVote: number | null })[]; matches: (RecipeCardT & { likes: number })[]; members: number }>(`/family/votes?date=${date}`), refetchInterval: 15_000 });
  const vote = useMutation({ mutationFn: (p: { recipeId: number; value: 1 | -1 }) => post("/family/votes", { ...p, date }), onSuccess: (d) => { haptic.select(); qc.setQueryData(["votes", date], d); } });
  const pending = q.data?.cards.filter((c) => c.myVote === null) ?? [];
  const cur = pending[0];
  return (
    <div>
      {q.data && q.data.matches.length > 0 && (
        <Card className="mb-3 border-olive bg-olive-soft p-3">
          <p className="text-sm font-semibold text-olive">Совпало у всех 🎉</p>
          {q.data.matches.map((m) => <Link key={m.id} href={`/recipes/${m.slug}`} className="mt-1 block font-medium underline">{m.title}</Link>)}
        </Card>
      )}
      {cur ? (
        <Card className="overflow-hidden">
          <FoodArt category={cur.category} cover={cur.coverPath} className="h-36 w-full" />
          <div className="p-3">
            <p className="font-semibold">{cur.title}</p><p className="text-xs text-ink-soft">{minutes(cur.totalMinutes)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => vote.mutate({ recipeId: cur.id, value: -1 })}><ThumbsDown className="size-4" />Нет</Button>
              <Button onClick={() => vote.mutate({ recipeId: cur.id, value: 1 })}><Heart className="size-4" />Хочу</Button>
            </div>
          </div>
        </Card>
      ) : q.isSuccess && <p className="text-sm text-ink-soft">Вы проголосовали за все варианты на сегодня. {q.data.members > 1 ? "Ждём остальных." : "Пригласите близких, чтобы найти совпадения."}</p>}
      {q.data && <p className="mt-2 text-xs text-ink-soft">Варианты подобраны с учётом ограничений всех участников. <span className={cn(pending.length ? "" : "hidden")}>Осталось {pending.length}.</span></p>}
      <Badge className="mt-2"><Share2 className="size-3" />Голоса обновляются автоматически</Badge>
    </div>
  );
}

export default function FamilyPage() { return <Suspense><FamilyInner /></Suspense>; }
