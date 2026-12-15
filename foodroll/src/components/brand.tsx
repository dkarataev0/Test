import { cn } from "@/lib/utils";

/** Колпак шефа из логотипа FoodRoll (контур). */
export function ChefHatMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 56" className={className} fill="none" aria-hidden>
      <path d="M18 44V34c-6-1-10-6-10-12 0-7 6-12 13-11 2-6 7-9 12-9s10 3 12 9c7-1 13 4 13 11 0 6-4 11-10 12v10z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 36c5-2 11-2 16 0" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <path d="M52 6l4-5M56 13l6-2M55 20l6 2" stroke="var(--color-flame)" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Словесный знак «FoodRoll»: кремовое Food + оранжевое Roll, с подчёркиванием-взмахом. */
export function Wordmark({ className, hat = true, size = "md" }: { className?: string; hat?: boolean; size?: "sm" | "md" | "lg" }) {
  const text = { sm: "text-xl", md: "text-3xl", lg: "text-5xl" }[size];
  const hatSize = { sm: "h-5", md: "h-8", lg: "h-14" }[size];
  return (
    <span className={cn("inline-flex flex-col items-center leading-none", className)} aria-label="FoodRoll">
      {hat && <ChefHatMark className={cn(hatSize, "mb-1 w-auto")} />}
      <span className={cn("font-display", text)} aria-hidden>
        <span>Food</span><span className="text-[var(--color-flame)]">Roll</span>
      </span>
      <span className="swoosh mt-1 w-4/5" aria-hidden />
    </span>
  );
}

/** Круглый логотип (картинка из брендбука). */
export function LogoBadge({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/logo.webp" alt="FoodRoll" width={512} height={512} className={cn("rounded-full", className)} />;
}
