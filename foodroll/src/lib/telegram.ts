"use client";
/** Типизированная обёртка над официальным telegram-web-app.js. Вне Telegram все методы — безопасные no-op. */

type Haptic = "light" | "medium" | "heavy" | "rigid" | "soft";
interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name: string }; start_param?: string };
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  ready(): void;
  expand(): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  setBottomBarColor?(c: string): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  isVersionAtLeast(v: string): boolean;
  openLink(url: string, o?: { try_instant_view?: boolean }): void;
  openTelegramLink(url: string): void;
  openInvoice(url: string, cb?: (status: "paid" | "cancelled" | "failed" | "pending") => void): void;
  requestWriteAccess?(cb?: (ok: boolean) => void): void;
  showConfirm?(msg: string, cb: (ok: boolean) => void): void;
  HapticFeedback?: { impactOccurred(s: Haptic): void; notificationOccurred(t: "error" | "success" | "warning"): void; selectionChanged(): void };
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  onEvent?(e: string, cb: () => void): void;
  offEvent?(e: string, cb: () => void): void;
}

declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }

export function webApp(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  const w = window.Telegram?.WebApp;
  return w && w.initData ? w : null;
}

export const initData = (): string => webApp()?.initData ?? "";
export const inTelegram = (): boolean => webApp() !== null;
export const startParam = (): string | null => webApp()?.initDataUnsafe.start_param ?? null;

let hapticsOn = true;
export function setHaptics(on: boolean): void { hapticsOn = on; }
export const haptic = {
  tap: () => { if (hapticsOn) webApp()?.HapticFeedback?.impactOccurred("light"); },
  select: () => { if (hapticsOn) webApp()?.HapticFeedback?.selectionChanged(); },
  success: () => { if (hapticsOn) webApp()?.HapticFeedback?.notificationOccurred("success"); },
  error: () => { if (hapticsOn) webApp()?.HapticFeedback?.notificationOccurred("error"); },
  roll: () => { if (hapticsOn) webApp()?.HapticFeedback?.impactOccurred("medium"); },
};

export function openExternal(url: string): void {
  const w = webApp();
  if (w) w.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

export function openInvoice(url: string): Promise<"paid" | "cancelled" | "failed" | "pending"> {
  return new Promise((resolve) => {
    const w = webApp();
    if (!w) { window.open(url, "_blank"); resolve("pending"); return; }
    w.openInvoice(url, resolve);
  });
}

export function requestWriteAccess(): Promise<boolean> {
  return new Promise((resolve) => {
    const w = webApp();
    if (!w?.requestWriteAccess) { resolve(false); return; }
    w.requestWriteAccess(resolve);
  });
}

export function shareToTelegram(text: string, url?: string): void {
  const link = `https://t.me/share/url?url=${encodeURIComponent(url ?? "")}&text=${encodeURIComponent(text)}`;
  const w = webApp();
  if (w) w.openTelegramLink(link);
  else window.open(link, "_blank");
}

export function setupWebApp(theme: "light" | "dark"): void {
  const w = webApp();
  if (!w) return;
  w.ready();
  w.expand();
  w.disableVerticalSwipes?.();
  const bg = theme === "dark" ? "#0c120e" : "#fbf5ec";
  w.setHeaderColor?.(bg);
  w.setBackgroundColor?.(bg);
  w.setBottomBarColor?.(bg);
}

export function telegramScheme(): "light" | "dark" | null { return webApp()?.colorScheme ?? null; }
