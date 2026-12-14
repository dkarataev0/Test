"use client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ToastProvider } from "./ui/toast";
import { get, HttpError } from "@/lib/api";
import { setHaptics, setupWebApp, telegramScheme } from "@/lib/telegram";

export interface Me {
  user: { id: number; firstName: string; isAdmin: boolean; adminRole: string | null; onboarded: boolean; isDemo: boolean };
  preferences: { city: string | null; peopleCount: number; favoriteCategories: string[]; dislikedIngredients: number[]; allergens: string[]; diets: string[]; budgetPerPortionRub: number | null; maxCookMinutes: number | null; equipment: string[]; preferredStores: string[] };
  settings: { theme: "light" | "dark" | "system"; timezone: string; haptics: boolean; sound: boolean; modes: string[]; notifyDailyIdea: boolean; notifyDailyTime: string | null; notifyShopping: boolean; notifyFamily: boolean; botCanWrite: boolean };
  pro: { isPro: boolean; proUntil: string | null; limits: { menuDays: number; aiPerDay: number; favorites: number } | null };
  flags: Record<string, boolean>;
  family: { id: number; name: string; members: number } | null;
  cooking: { id: number; recipeId: number; slug: string; servings: number; currentStep: number } | null;
  demo: boolean;
  notifyTimeSelectable: boolean;
}

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (n, e) => !(e instanceof HttpError && e.status < 500) && n < 2,
        retryDelay: (n) => Math.min(800 * 2 ** n, 5000),
      },
      mutations: { retry: 0 },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(makeQueryClient);
  return <QueryClientProvider client={qc}><ToastProvider>{children}</ToastProvider></QueryClientProvider>;
}

const MeCtx = createContext<Me | null>(null);
export const useMe = (): Me => {
  const m = useContext(MeCtx);
  if (!m) throw new Error("useMe outside MeGate");
  return m;
};

export function applyTheme(theme: "light" | "dark" | "system"): void {
  const dark = theme === "dark" || (theme === "system" && (telegramScheme() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark");
  document.documentElement.classList.toggle("dark", dark);
  try { localStorage.setItem("fr-theme", theme); } catch {}
  setupWebApp(dark ? "dark" : "light");
}

export function useMeQuery() {
  return useQuery({ queryKey: ["me"], queryFn: () => get<Me>("/me"), staleTime: 60_000 });
}

export function MeGate({ children, fallback }: { children: ReactNode; fallback: (e: unknown) => ReactNode }) {
  const q = useMeQuery();
  useEffect(() => {
    if (!q.data) return;
    setHaptics(q.data.settings.haptics);
    applyTheme(q.data.settings.theme);
  }, [q.data]);
  if (q.isPending) return <Splash />;
  if (q.error) return <>{fallback(q.error)}</>;
  return <MeCtx.Provider value={q.data}>{children}</MeCtx.Provider>;
}

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-3">
        <div className="grid size-16 place-items-center rounded-3xl bg-olive text-3xl animate-pulse" aria-hidden>🍳</div>
        <p className="text-sm text-ink-soft">FoodRoll</p>
      </div>
    </div>
  );
}
