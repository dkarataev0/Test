"use client";
import Link from "next/link";
import { Clock, Flame, Sparkles, Wallet } from "lucide-react";
import { FoodArt } from "./food-art";
import { Badge } from "./ui/misc";
import { cn, minutes, rub } from "@/lib/utils";
import { categoryTitle } from "@/domain/categories";

export interface Card {
  id: number; slug: string; title: string; description: string; category: string; totalMinutes: number; difficulty: number; baseServings: number;
  tags: string[]; allergens: string[]; kcalPerPortion: number | null; costPerPortion: number | null; costComplete: boolean; hasDemoPrices: boolean;
  isAiGenerated: boolean; coverPath: string | null; coverIsAi: boolean; ingredientCount: number; pantryMatch?: number;
}

export function CostLabel({ c, perPortion = true }: { c: Pick<Card, "costPerPortion" | "costComplete" | "hasDemoPrices">; perPortion?: boolean }) {
  if (c.costPerPortion === null) return <span className="text-ink-soft">нет цен</span>;
  return <span title={c.hasDemoPrices ? "Демо-цены, не реальные" : "Примерная стоимость"}>{c.costComplete ? "≈" : "от"} {rub(c.costPerPortion)}{perPortion ? "/порц." : ""}{c.hasDemoPrices ? "*" : ""}</span>;
}

export function RecipeRow({ r, className }: { r: Card; className?: string }) {
  return (
    <Link href={`/recipes/${r.slug}`} className={cn("flex gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-2.5 active:scale-[.99] transition", className)}>
      <FoodArt category={r.category} cover={r.coverPath} className="size-20 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-start gap-2">
          <p className="line-clamp-2 font-semibold leading-snug">{r.title}</p>
          {r.isAiGenerated && <Badge tone="terra"><Sparkles className="size-3" />ИИ</Badge>}
        </div>
        <p className="mt-0.5 text-xs text-ink-soft">{categoryTitle(r.category)}</p>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{minutes(r.totalMinutes)}</span>
          <span className="inline-flex items-center gap-1"><Wallet className="size-3.5" /><CostLabel c={r} /></span>
          {r.kcalPerPortion !== null && <span className="inline-flex items-center gap-1"><Flame className="size-3.5" />{r.kcalPerPortion} ккал</span>}
          {r.pantryMatch !== undefined && r.pantryMatch > 0 && <span className="font-medium text-olive">есть {r.pantryMatch}%</span>}
        </div>
      </div>
    </Link>
  );
}
