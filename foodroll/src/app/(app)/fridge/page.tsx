"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Barcode, Camera, ChefHat, Mic, Plus, Receipt, Search, Trash2, Type } from "lucide-react";
import { BackLink } from "@/components/back-button";
import { useMe } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card, Chip, Empty, Input, Notice, Segmented, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { SHOP_CATEGORIES } from "@/domain/shopping";
import { del, get, patch, post } from "@/lib/api";
import { haptic } from "@/lib/telegram";
import { cn, qty } from "@/lib/utils";
import type { PantryItem } from "@/lib/types";

type Status = PantryItem["status"];
const STATUSES: { value: Status; label: string }[] = [{ value: "have", label: "Есть" }, { value: "low", label: "Мало" }, { value: "none", label: "Нет" }, { value: "unknown", label: "?" }];
const QUICK = ["Яйца куриные", "Молоко 2,5%", "Картофель", "Лук репчатый", "Морковь", "Куриное филе", "Сыр твёрдый", "Масло сливочное 82,5%", "Гречка", "Рис длиннозёрный", "Макароны", "Помидоры", "Огурцы", "Сметана 20%", "Творог 5%", "Мука пшеничная", "Сахар", "Масло подсолнечное"];

interface Suggestion { raw: string; ingredientId: number | null; name: string | null; quantity: number | null; unit: string | null; confidence: number }
type Ing = { id: number; name: string; baseUnit: string; shopCategory: string };

export default function FridgePage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<null | "search" | "text" | "confirm">(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileKind, setFileKind] = useState<"photo" | "receipt">("photo");

  const q = useQuery({ queryKey: ["pantry"], queryFn: () => get<PantryItem[]>("/pantry") });
  const all = useQuery({ queryKey: ["ingredients", term], queryFn: () => get<Ing[]>(`/ingredients?q=${encodeURIComponent(term)}`), enabled: mode === "search" || mode === null });
  const quickIng = useQuery({ queryKey: ["ingredients-quick"], queryFn: async () => (await Promise.all(QUICK.map((n) => get<Ing[]>(`/ingredients?q=${encodeURIComponent(n)}`)))).map((r, i) => r.find((x) => x.name === QUICK[i])).filter((x): x is Ing => Boolean(x)), staleTime: Infinity });

  const set = (data: PantryItem[]) => { qc.setQueryData(["pantry"], data); void qc.invalidateQueries({ queryKey: ["recipes"] }); };
  const upsert = useMutation({
    mutationFn: (p: { items: { ingredientId: number; status: Status; quantity?: number | null }[]; reason?: string }) => post<PantryItem[]>("/pantry", p),
    onSuccess: (d) => { haptic.success(); set(d); },
    onError: (e) => toast.error(e),
  });
  const update = useMutation({
    mutationFn: (p: { id: number; status?: Status; quantity?: number | null }) => patch(`/pantry/${p.id}`, p),
    onMutate: (p) => { const prev = qc.getQueryData<PantryItem[]>(["pantry"]); if (prev) qc.setQueryData(["pantry"], prev.map((x) => x.id === p.id ? { ...x, ...p } : x)); return { prev }; },
    onError: (e, _p, ctx) => { if (ctx?.prev) qc.setQueryData(["pantry"], ctx.prev); toast.error(e); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["pantry"] }),
  });
  const remove = useMutation({ mutationFn: (id: number) => del(`/pantry/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["pantry"] }) });
  const parse = useMutation({
    mutationFn: (t: string) => post<{ items: Suggestion[] }>("/pantry/parse", { text: t }),
    onSuccess: (r) => { setSuggestions(r.items); setMode("confirm"); },
    onError: (e) => toast.error(e),
  });
  const recognize = useMutation({
    mutationFn: async (f: File) => {
      const b64 = await fileToBase64(f);
      return post<{ items: Suggestion[] }>("/pantry/recognize", { kind: fileKind, mime: b64.mime, base64: b64.data });
    },
    onSuccess: (r) => { setSuggestions(r.items); setMode("confirm"); },
    onError: (e) => toast.error(e),
  });
  const barcode = useMutation({
    mutationFn: (code: string) => get<{ found: boolean; productName?: string; items: Suggestion[] }>(`/pantry/barcode?code=${code}`),
    onSuccess: (r) => { if (!r.found) { toast.error(new Error("Товар не найден в открытой базе. Введите название вручную.")); setMode("text"); return; } setSuggestions(r.items); setMode("confirm"); },
    onError: (e) => toast.error(e),
  });

  const items = useMemo(() => q.data ?? [], [q.data]);
  const have = new Set(items.map((i) => i.ingredientId));
  const groups = useMemo(() => {
    const m = new Map<string, PantryItem[]>();
    for (const i of items) m.set(i.shopCategory, [...(m.get(i.shopCategory) ?? []), i]);
    return [...m];
  }, [items]);

  const voice = () => {
    const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!SR) { toast.error(new Error("Голосовой ввод не поддерживается на этом устройстве. Используйте текст.")); setMode("text"); return; }
    const r = new SR(); r.lang = "ru-RU"; r.interimResults = false;
    r.onresult = (e) => { const t = e.results[0]?.[0]?.transcript ?? ""; setText(t); parse.mutate(t); };
    r.onerror = () => toast.error(new Error("Не удалось распознать речь"));
    r.start(); haptic.tap(); toast.ok("Говорите: например, «молоко, два яйца, сыр»");
  };
  const scan = async () => {
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(s: ImageBitmapSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!BD) { toast.error(new Error("Сканер штрихкодов не поддерживается на этом устройстве")); return; }
    const input = document.createElement("input"); input.type = "file"; input.accept = "image/*"; input.capture = "environment";
    input.onchange = async () => {
      const f = input.files?.[0]; if (!f) return;
      const codes = await new BD({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }).detect(await createImageBitmap(f)).catch(() => []);
      if (!codes[0]) { toast.error(new Error("Штрихкод не найден на фото")); return; }
      barcode.mutate(codes[0].rawValue);
    };
    input.click();
  };

  return (
    <div className="pt-safe px-4 pb-6">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/" /><h1 className="text-2xl font-semibold">Мой холодильник</h1></div>
      {me.family && <p className="mt-1 text-xs text-olive">Общий холодильник семьи «{me.family.name}»</p>}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" onClick={() => setMode("search")}><Search className="size-5" />Найти</Button>
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" onClick={() => setMode("text")}><Type className="size-5" />Текстом</Button>
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" onClick={voice} loading={parse.isPending && mode !== "text"}><Mic className="size-5" />Голосом</Button>
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" disabled={!me.flags.ai_recognition} onClick={() => { setFileKind("photo"); fileRef.current?.click(); }} loading={recognize.isPending && fileKind === "photo"}><Camera className="size-5" />Фото</Button>
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" disabled={!me.flags.ai_recognition} onClick={() => { setFileKind("receipt"); fileRef.current?.click(); }} loading={recognize.isPending && fileKind === "receipt"}><Receipt className="size-5" />Чек</Button>
        <Button variant="outline" className="h-16 flex-col gap-1 text-xs" onClick={scan} loading={barcode.isPending}><Barcode className="size-5" />Штрихкод</Button>
      </div>
      {!me.flags.ai_recognition && <p className="mt-1.5 text-xs text-ink-soft">Распознавание фото и чеков пока выключено.</p>}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) recognize.mutate(f); e.target.value = ""; }} />

      <p className="mb-1.5 mt-5 text-sm font-medium">Быстро добавить</p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none">
        {quickIng.data?.filter((i) => !have.has(i.id)).map((i) => <Chip key={i.id} onClick={() => upsert.mutate({ items: [{ ingredientId: i.id, status: "have" }] })}><Plus className="mr-1 inline size-3" />{i.name}</Chip>)}
      </div>

      {items.length > 0 && (
        <Button asChild variant="soft" block className="mt-5"><Link href="/recipes?fromPantry=1"><ChefHat className="size-4" />Приготовить из того, что есть</Link></Button>
      )}

      {q.isPending && <Skeleton className="mt-4 h-48" />}
      {q.isSuccess && items.length === 0 && <Empty title="Холодильник пуст" text="Добавьте, что есть дома, — будем предлагать блюда без лишних покупок и не включать это в список покупок." />}
      {groups.map(([cat, list]) => (
        <section key={cat} className="mt-5">
          <h2 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{SHOP_CATEGORIES[cat] ?? "Другое"}</h2>
          <Card className="divide-y divide-line">
            {list.map((i) => (
              <div key={i.id} className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("font-medium", i.status === "none" && "text-ink-soft line-through")}>{i.name}</span>
                  <button onClick={() => remove.mutate(i.id)} className="grid size-8 place-items-center text-ink-soft" aria-label={`Удалить ${i.name}`}><Trash2 className="size-4" /></button>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <Segmented className="flex-1 p-0.5" value={i.status} onChange={(s) => update.mutate({ id: i.id, status: s })} options={STATUSES} />
                  <QtyInput key={`${i.id}:${i.quantity ?? ""}`} item={i} onSave={(quantity) => update.mutate({ id: i.id, quantity })} />
                </div>
                {i.expiresOn && <p className="mt-1 text-xs text-warn">Годен до {new Date(i.expiresOn).toLocaleDateString("ru-RU")}</p>}
              </div>
            ))}
          </Card>
        </section>
      ))}

      <Sheet open={mode === "search"} onOpenChange={(o) => !o && setMode(null)} title="Добавить продукт">
        <Input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Например, творог" />
        <div className="mt-2 max-h-[50dvh] divide-y divide-line overflow-y-auto">
          {all.data?.map((i) => (
            <button key={i.id} disabled={have.has(i.id)} onClick={() => upsert.mutate({ items: [{ ingredientId: i.id, status: "have" }] })} className="flex w-full items-center justify-between py-3 text-left disabled:opacity-50">
              <span>{i.name}</span>{have.has(i.id) ? <span className="text-xs text-olive">уже есть</span> : <Plus className="size-4 text-olive" />}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={mode === "text"} onOpenChange={(o) => !o && setMode(null)} title="Перечислите продукты" description="Через запятую или с новой строки, можно с количеством">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} autoFocus className="w-full rounded-2xl border border-line bg-surface p-3 outline-none focus:border-olive" placeholder="молоко 1 л, 6 яиц, сыр 200 г, картошка" />
        <Button block className="mt-3" disabled={!text.trim()} loading={parse.isPending} onClick={() => parse.mutate(text)}>Распознать</Button>
      </Sheet>

      <Sheet open={mode === "confirm"} onOpenChange={(o) => !o && setMode(null)} title="Проверьте список" description="Добавим только то, что вы подтвердите">
        <Confirm suggestions={suggestions} onDone={(items) => { upsert.mutate({ items, reason: "ai_confirmed" }); setMode(null); setText(""); }} />
      </Sheet>
    </div>
  );
}

function QtyInput({ item, onSave }: { item: PantryItem; onSave: (q: number | null) => void }) {
  const [v, setV] = useState(item.quantity?.toString() ?? "");
  const unit = { g: "г", ml: "мл", pcs: "шт" }[item.baseUnit] ?? "";
  return (
    <label className="flex h-9 w-24 items-center rounded-xl border border-line bg-surface px-2 text-sm">
      <input inputMode="decimal" value={v} placeholder="кол-во" aria-label={`Количество, ${unit}`} className="w-full bg-transparent outline-none"
        onChange={(e) => setV(e.target.value.replace(/[^\d.,]/g, ""))}
        onBlur={() => { const n = v ? Number(v.replace(",", ".")) : null; if (n !== item.quantity && (n === null || Number.isFinite(n))) onSave(n); }} />
      <span className="text-ink-soft">{unit}</span>
    </label>
  );
}

function Confirm({ suggestions, onDone }: { suggestions: Suggestion[]; onDone: (items: { ingredientId: number; status: Status; quantity: number | null }[]) => void }) {
  const [sel, setSel] = useState(() => new Set(suggestions.filter((s) => s.ingredientId && s.confidence >= 0.6).map((_, i) => i)));
  const recognized = suggestions.map((s, i) => ({ s, i })).filter(({ s }) => s.ingredientId);
  const unknown = suggestions.filter((s) => !s.ingredientId);
  return (
    <>
      <div className="divide-y divide-line">
        {recognized.map(({ s, i }) => (
          <label key={i} className="flex items-center gap-3 py-2.5">
            <input type="checkbox" className="size-5 accent-[var(--color-olive)]" checked={sel.has(i)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(i); else n.delete(i); setSel(n); }} />
            <span className="flex-1"><span className="font-medium">{s.name}</span>{s.quantity !== null && <span className="ml-2 text-sm text-ink-soft">{qty(s.quantity, s.unit)}</span>}<span className="block text-xs text-ink-soft">«{s.raw}»{s.confidence < 0.6 && " · не уверены"}</span></span>
          </label>
        ))}
      </div>
      {unknown.length > 0 && <Notice>Не распознали: {unknown.map((u) => u.raw).join(", ")}. Добавьте через поиск.</Notice>}
      {recognized.length === 0 && <Notice>Ничего не распознали. Попробуйте написать проще: «молоко, яйца».</Notice>}
      <Button block className="mt-3" disabled={sel.size === 0} onClick={() => onDone([...sel].map((i) => suggestions[i]!).map((s) => ({ ingredientId: s.ingredientId!, status: "have" as const, quantity: s.quantity })))}>Добавить {sel.size}</Button>
    </>
  );
}

interface SpeechRec { lang: string; interimResults: boolean; start(): void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void }

async function fileToBase64(f: File): Promise<{ data: string; mime: string }> {
  // Сжимаем на клиенте до ~1600px JPEG: меньше трафика и стоимость распознавания.
  const bmp = await createImageBitmap(f);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.82);
  return { data: url.split(",")[1]!, mime: "image/jpeg" };
}
