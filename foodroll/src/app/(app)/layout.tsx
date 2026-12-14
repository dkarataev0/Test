"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MeGate, Providers, Splash, useMe } from "@/components/providers";
import { BottomNav } from "@/components/bottom-nav";
import { HttpError, track } from "@/lib/api";
import { startParam } from "@/lib/telegram";

function Shell({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const path = usePathname();
  const router = useRouter();
  // Приглашение в семью принимается и до онбординга
  const needsOnboarding = !me.user.onboarded && !path.startsWith("/onboarding") && !path.startsWith("/profile/family");
  const immersive = path.startsWith("/cook/") || path.startsWith("/onboarding");

  useEffect(() => { track("app_open"); }, []);
  useEffect(() => {
    // Приглашение в семью: ?join=TOKEN или start_param join_TOKEN
    const sp = startParam();
    const join = new URLSearchParams(location.search).get("join") ?? (sp?.startsWith("join_") ? sp.slice(5) : null);
    if (join && !path.startsWith("/profile")) { router.replace(`/profile/family?join=${encodeURIComponent(join)}`); return; }
    if (sp?.startsWith("r_") && path === "/") { router.replace(`/recipes/${sp.slice(2)}`); return; }
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, path, router]);

  // Пока идёт переход на онбординг, не показываем экран, с которого уходим
  if (needsOnboarding) return <Splash />;

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      {me.demo && <div className="pt-safe bg-terra px-4 py-1.5 text-center text-xs font-medium text-white">Демо-режим: тестовые данные, без входа через Telegram</div>}
      <main className={immersive ? "" : "pb-[calc(var(--safe-bottom)+88px)]"}>{children}</main>
      {!immersive && <BottomNav />}
    </div>
  );
}

function AuthError({ error }: { error: unknown }) {
  const unauthorized = error instanceof HttpError && error.status === 401;
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-3xl bg-olive text-3xl" aria-hidden>🍳</div>
        <h1 className="text-xl font-semibold">{unauthorized ? "Откройте FoodRoll в Telegram" : "Не удалось загрузить"}</h1>
        <p className="mt-2 text-sm text-ink-soft">{unauthorized ? "Приложение работает внутри Telegram: найдите нашего бота и нажмите «Открыть»." : error instanceof Error ? error.message : "Проверьте соединение и попробуйте ещё раз."}</p>
        {!unauthorized && <button className="mt-4 h-11 rounded-2xl bg-olive px-5 text-olive-ink" onClick={() => location.reload()}>Повторить</button>}
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <MeGate fallback={(e) => <AuthError error={e} />}>
        <Shell>{children}</Shell>
      </MeGate>
    </Providers>
  );
}
