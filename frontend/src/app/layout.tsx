import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Be_Vietnam_Pro } from "next/font/google";
import type { ReactNode } from "react";

import { Providers } from "@/components/providers";
import { cn } from "@/lib/utils";

import "./globals.css";

// Newsroom content is Vietnamese, so the UI font must ship the Vietnamese subset.
const sans = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AI Newsroom Platform",
  description:
    "Centralized human-in-the-loop news-to-video production workspace.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const locale = await getLocale();

  return (
    <html lang={locale} className={cn("font-sans", sans.variable)} suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
