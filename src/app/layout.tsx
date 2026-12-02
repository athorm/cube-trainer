import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${APP_NAME} — 3×3 Speedcubing Timer & CFOP Trainer`,
  description:
    "Desktop 3×3 Rubik's cube timer, WCA scramble generator, CFOP algorithm library, and case trainer.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased bg-[#09090b] text-zinc-100">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
