"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ChefHat, Home, ShoppingBasket, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/telegram";

const ITEMS = [
  { href: "/", label: "Главная", icon: Home },
  { href: "/recipes", label: "Рецепты", icon: ChefHat },
  { href: "/menu", label: "Меню", icon: CalendarDays },
  { href: "/shopping", label: "Покупки", icon: ShoppingBasket },
  { href: "/profile", label: "Профиль", icon: User },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-milk/95 backdrop-blur pb-safe" aria-label="Основная навигация">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} onClick={() => haptic.select()} aria-current={active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] transition", active ? "text-olive font-semibold" : "text-ink-soft")}>
                <Icon className="size-[22px]" strokeWidth={active ? 2.4 : 1.8} />{label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
