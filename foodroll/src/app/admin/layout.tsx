"use client";
import { MeGate, Providers } from "@/components/providers";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <MeGate fallback={(e) => <p className="p-6">{e instanceof Error ? e.message : "Ошибка"}</p>}>{children}</MeGate>
    </Providers>
  );
}
