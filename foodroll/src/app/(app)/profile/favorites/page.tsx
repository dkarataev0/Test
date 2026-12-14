"use client";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { BackLink } from "@/components/back-button";
import { RecipeRow, type Card } from "@/components/recipe-card";
import { Empty, Skeleton } from "@/components/ui/misc";
import { get } from "@/lib/api";

export default function FavoritesPage() {
  const q = useQuery({ queryKey: ["favorites"], queryFn: () => get<Card[]>("/favorites") });
  return (
    <div className="pt-safe px-4">
      <div className="flex items-center gap-3 pt-4"><BackLink fallback="/profile" /><h1 className="text-2xl font-semibold">Избранное</h1></div>
      <div className="mt-4 flex flex-col gap-2.5">
        {q.isPending && <Skeleton className="h-24" />}
        {q.data?.map((r) => <RecipeRow key={r.id} r={r} />)}
      </div>
      {q.data?.length === 0 && <Empty icon={<Heart />} title="Пока пусто" text="Нажмите на сердечко в рецепте, чтобы сохранить его здесь." />}
    </div>
  );
}
