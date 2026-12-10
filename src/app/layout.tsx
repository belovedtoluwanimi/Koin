import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Instrument_Serif } from "next/font/google";
import { ThemeSync } from "@/components/theme/theme-switcher";
import { KeepInputOnFormError } from "@/components/ui/form";
import { SITE_URL } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument-serif", display: "swap" });

export const metadata: Metadata = {
  // Absolute URLs for share images and canonical links come from the one site address (src/lib/site.ts).
  metadataBase: new URL(SITE_URL),
  title: { default: "KOIN — Church Connection, made intentional", template: "%s · KOIN" },
  description:
    "KOIN brings follow-up, discipleship, pastoral care, prayer and church communication into one intentional connection platform.",
  applicationName: "KOIN",
  openGraph: { siteName: "KOIN", type: "website", locale: "en_NG" },
  twitter: { card: "summary_large_image" },
  // Google Search Console ownership check (renders <meta name="google-site-verification">).
  verification: { google: "nzmpayzXf9YFRCRaYJc0JGVxfFvDhjxLkNms66gwqpQ" },
};

export const viewport: Viewport = {
  themeColor: "#0f1412",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Per-request nonce from src/proxy.ts; the Content Security Policy only lets nonced scripts run.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // suppressHydrationWarning: the pre-paint theme script adds the "dark" class before React hydrates.
    <html lang="en" className={`${geist.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        {children}
        <ThemeSync />
        <KeepInputOnFormError />
      </body>
    </html>
  );
}
