"use client";
import { type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/telegram";

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-card)] border border-line bg-surface", className)} {...p}>{children}</div>;
}

export function Chip({ active, children, onClick, className, ...p }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button type="button" aria-pressed={active} onClick={() => { haptic.select(); onClick?.(); }}
      className={cn("shrink-0 rounded-full border px-3.5 h-9 text-sm transition whitespace-nowrap",
        active ? "border-transparent bg-flame font-semibold" : "border-line bg-surface text-ink", className)} {...p}>
      {children}
    </button>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "olive" | "terra" | "warn"; children: ReactNode; className?: string }) {
  const t = { neutral: "bg-cream text-ink-soft", olive: "bg-olive-soft text-olive", terra: "bg-terra-soft text-terra", warn: "bg-warn-soft text-warn" }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", t, className)}>{children}</span>;
}

export function Stepper({ value, min = 1, max = 20, onChange, label }: { value: number; min?: number; max?: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="inline-flex items-center rounded-2xl border border-line bg-surface" role="group" aria-label={label}>
      <button type="button" className="grid size-10 place-items-center disabled:opacity-40" disabled={value <= min} aria-label="Меньше" onClick={() => { haptic.select(); onChange(value - 1); }}><Minus className="size-4" /></button>
      <span className="min-w-8 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className="grid size-10 place-items-center disabled:opacity-40" disabled={value >= max} aria-label="Больше" onClick={() => { haptic.select(); onChange(value + 1); }}><Plus className="size-4" /></button>
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-center justify-between gap-4 py-3">
      <span><span className="block text-[15px]">{label}</span>{hint && <span className="block text-xs text-ink-soft">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => { haptic.select(); onChange(!checked); }}
        className={cn("relative h-7 w-12 shrink-0 rounded-full transition", checked ? "bg-olive" : "bg-line")}>
        <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("flex rounded-2xl bg-cream p-1", className)} role="tablist">
      {options.map((o) => (
        <button key={String(o.value)} role="tab" aria-selected={o.value === value} type="button" onClick={() => { haptic.select(); onChange(o.value); }}
          className={cn("flex-1 rounded-xl px-2 py-2 text-sm transition", o.value === value ? "bg-surface font-semibold shadow-sm" : "text-ink-soft")}>{o.label}</button>
      ))}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-cream", className)} aria-hidden />;
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid size-14 place-items-center rounded-full bg-olive-soft text-olive">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-xs text-sm text-ink-soft">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-2 mt-6 flex items-center justify-between px-1"><h2 className="text-lg font-extrabold">{children}</h2>{action}</div>;
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "olive" | "terra"; children: ReactNode }) {
  const t = { warn: "bg-warn-soft text-warn", olive: "bg-olive-soft text-olive", terra: "bg-terra-soft text-terra" }[tone];
  return <div className={cn("rounded-2xl px-3.5 py-2.5 text-sm", t)}>{children}</div>;
}

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("h-11 w-full rounded-2xl border border-line bg-surface px-3.5 text-[15px] outline-none placeholder:text-ink-soft/70 focus:border-olive", p.className)} />;
}
