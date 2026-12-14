/* Собственные векторные иллюстрации категорий — используются вместо фото, пока у рецепта нет лицензированной фотографии. */
import { cn } from "@/lib/utils";

const BG: Record<string, string> = {
  breakfast: "#F4E4C1", lunch: "#E3E8CF", dinner: "#EBD5C8", salads: "#DCE8CF", soups: "#F1DCCB", snacks: "#EFE3CC",
  desserts: "#F3D9DE", baking: "#F0DFC4", drinks: "#D9E6EA", sides: "#E9E2CC", sauces: "#EED8CC", kids: "#E4DDEF",
};

function Art({ category }: { category: string }) {
  const ink = "#3b3a33", olive = "#6d7c35", terra = "#c2613a", cream = "#fffaf0", yolk = "#f2b632";
  switch (category) {
    case "breakfast": return <g><ellipse cx="60" cy="64" rx="34" ry="30" fill={cream} /><circle cx="64" cy="60" r="13" fill={yolk} /><circle cx="60" cy="56" r="4" fill="#fff" opacity=".6" /></g>;
    case "soups": return <g><path d="M24 54h72c0 20-16 32-36 32S24 74 24 54z" fill={terra} /><path d="M24 54h72" stroke={ink} strokeWidth="3" strokeLinecap="round" /><path d="M46 44c-4-6 4-8 0-14M60 44c-4-6 4-8 0-14M74 44c-4-6 4-8 0-14" stroke={ink} strokeWidth="2.5" fill="none" strokeLinecap="round" opacity=".55" /></g>;
    case "salads": return <g><path d="M22 58h76c0 18-17 30-38 30S22 76 22 58z" fill={cream} stroke={ink} strokeWidth="2.5" /><circle cx="44" cy="52" r="10" fill={olive} /><circle cx="62" cy="48" r="11" fill="#8fa24a" /><circle cx="78" cy="54" r="8" fill={terra} /><circle cx="54" cy="58" r="6" fill="#d64545" /></g>;
    case "desserts": return <g><path d="M36 58h48l-6 28H42z" fill={terra} /><path d="M32 58c0-14 12-24 28-24s28 10 28 24z" fill="#f7c6d0" /><circle cx="60" cy="30" r="6" fill="#d64545" /></g>;
    case "baking": return <g><path d="M22 76c4-26 22-40 38-40s34 14 38 40z" fill="#d9a35a" /><path d="M40 52l6 22M60 44v32M80 52l-6 22" stroke="#a8742d" strokeWidth="3" strokeLinecap="round" /></g>;
    case "drinks": return <g><path d="M42 30h36l-5 56H47z" fill={cream} stroke={ink} strokeWidth="2.5" /><path d="M44 48h32l-3 36H47z" fill={terra} opacity=".85" /><path d="M66 22l-6 30" stroke={olive} strokeWidth="3" strokeLinecap="round" /></g>;
    case "sides": return <g><ellipse cx="60" cy="66" rx="38" ry="18" fill={cream} stroke={ink} strokeWidth="2.5" /><ellipse cx="60" cy="60" rx="26" ry="12" fill="#c99a52" /><circle cx="50" cy="56" r="2" fill="#8a6430" /><circle cx="64" cy="54" r="2" fill="#8a6430" /><circle cx="70" cy="60" r="2" fill="#8a6430" /></g>;
    case "sauces": return <g><path d="M30 62c0-12 14-18 30-18h18l14-8-4 14c2 4 2 8 0 12-4 12-18 18-30 18s-28-6-28-18z" fill={cream} stroke={ink} strokeWidth="2.5" /><path d="M36 60c8 6 32 6 44 0" stroke={terra} strokeWidth="5" strokeLinecap="round" /></g>;
    case "snacks": return <g><rect x="28" y="48" width="64" height="12" rx="6" fill="#d9a35a" /><rect x="30" y="40" width="60" height="9" rx="4" fill={olive} /><rect x="28" y="60" width="64" height="10" rx="5" fill={terra} /><rect x="28" y="70" width="64" height="10" rx="5" fill="#d9a35a" /></g>;
    case "kids": return <g><circle cx="60" cy="62" r="28" fill={cream} stroke={ink} strokeWidth="2.5" /><circle cx="50" cy="56" r="3" fill={ink} /><circle cx="70" cy="56" r="3" fill={ink} /><path d="M48 68c6 6 18 6 24 0" stroke={terra} strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M60 22l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill={yolk} /></g>;
    case "dinner": return <g><rect x="28" y="46" width="64" height="34" rx="10" fill={terra} /><rect x="22" y="42" width="76" height="8" rx="4" fill={ink} /><rect x="54" y="34" width="12" height="8" rx="3" fill={ink} /><path d="M18 56h10M92 56h10" stroke={ink} strokeWidth="4" strokeLinecap="round" /></g>;
    default: return <g><circle cx="60" cy="60" r="32" fill={cream} stroke={ink} strokeWidth="2.5" /><circle cx="60" cy="60" r="20" fill={olive} opacity=".85" /><path d="M20 30v28M26 30v28M23 58v32M100 30c-8 4-8 22 0 26v34" stroke={ink} strokeWidth="2.5" strokeLinecap="round" fill="none" /></g>;
  }
}

export function FoodArt({ category, className, cover }: { category: string; className?: string; cover?: string | null }) {
  if (cover) {
    // eslint-disable-next-line @next/next/no-img-element -- внешние URL из Storage, размеры задаются контейнером
    return <img src={cover} alt="" loading="lazy" decoding="async" className={cn("object-cover", className)} />;
  }
  return (
    <div className={cn("grid place-items-center overflow-hidden", className)} style={{ background: BG[category] ?? "#EFE6D6" }} role="img" aria-label="Иллюстрация вместо фото">
      <svg viewBox="0 0 120 110" className="h-[78%] w-[78%]" aria-hidden><Art category={category} /></svg>
    </div>
  );
}
