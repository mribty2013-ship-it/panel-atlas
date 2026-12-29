import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { getDict } from "@/lib/i18n";
import "./globals.css";

const sans = localFont({
  src: [
    { path: "../fonts/Manrope-Regular.ttf", weight: "400" },
    { path: "../fonts/Manrope-Semi.ttf", weight: "600" },
    { path: "../fonts/Manrope-Bold.ttf", weight: "700" },
  ],
  variable: "--font-sans",
});

const display = localFont({
  src: [
    { path: "../fonts/Syne-Semi.ttf", weight: "600" },
    { path: "../fonts/Syne-Bold.ttf", weight: "700" },
    { path: "../fonts/Syne-Extra.ttf", weight: "800" },
  ],
  variable: "--font-display",
});

const arabic = localFont({
  src: [
    { path: "../fonts/NotoSansArabic-Regular.ttf", weight: "400" },
    { path: "../fonts/NotoSansArabic-Bold.ttf", weight: "700" },
  ],
  variable: "--font-arabic",
});

export const metadata: Metadata = {
  title: "Panel Atlas",
  description: "Le réseau IPTV, en direct: commande, carte et pulse.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, dir } = await getDict();
  const theme = (await cookies()).get("theme")?.value === "light" ? "light" : "dark";
  return (
    <html lang={locale} dir={dir} data-theme={theme}>
      <head>
        <meta property="og:title" content="Panel Atlas" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body className={`${sans.variable} ${display.variable} ${arabic.variable}`}>{children}</body>
    </html>
  );
}
