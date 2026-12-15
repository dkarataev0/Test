import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "@fontsource-variable/nunito/wght.css";
import "@fontsource-variable/nunito/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "FoodRoll — что приготовить сегодня",
  description: "Идеи блюд, меню на неделю, список покупок и холодильник в Telegram.",
  robots: { index: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fbf5ec" }, { media: "(prefers-color-scheme: dark)", color: "#0c120e" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* Тема до гидрации, чтобы не мигало. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('fr-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js?59" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}
