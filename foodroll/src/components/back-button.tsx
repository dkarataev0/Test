"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { webApp } from "@/lib/telegram";

/** Нативная кнопка «Назад» Telegram; вне Telegram — обычная кнопка в шапке. */
export function useTelegramBack(fallback = "/") {
  const router = useRouter();
  useEffect(() => {
    const bb = webApp()?.BackButton;
    if (!bb) return;
    const go = () => (history.length > 1 ? router.back() : router.push(fallback));
    bb.show();
    bb.onClick(go);
    return () => { bb.offClick(go); bb.hide(); };
  }, [router, fallback]);
}

export function BackLink({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  useTelegramBack(fallback);
  if (webApp()) return null;
  return (
    <button onClick={() => (history.length > 1 ? router.back() : router.push(fallback))} className="grid size-10 place-items-center rounded-full bg-surface/90 shadow-sm" aria-label="Назад">
      <ChevronLeft className="size-5" />
    </button>
  );
}
