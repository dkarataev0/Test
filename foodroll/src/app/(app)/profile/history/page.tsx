"use client";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { BackLink } from "@/components/back-button";
import { RecipeRow, type Card } from "@/components/recipe-card";
import { Empty, Skeleton } from "@/components/ui/misc";
import { get } from "@/lib/api";

export default function HistoryPage() {
  const q = useQuery({ queryKey: ["history"], queryFn: () => get<{ at: string; event: string; recipe: Card }[]>("/history") });
  return (
    <div className="pt-safe px-4">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/profile" /><h1 className="text-2xl font-semibold">История</h1></div>
      <div className="mt-4 flex flex-col gap-2.5">
        {q.isPending && <Skeleton className="h-24" />}
        {q.data?.map((h, i) => (
          <div key={i}>
            <p className="mb-1 px-1 text-xs text-ink-soft">{h.event === "cooked" ? "Приготовлено" : "Открыто"} · {new Date(h.at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
            <RecipeRow r={h.recipe} />
          </div>
        ))}
      </div>
      {q.data?.length === 0 && <Empty icon={<History />} title="История пуста" text="Здесь появятся рецепты, которые вы открывали и готовили." />}
    </div>
  );
}
