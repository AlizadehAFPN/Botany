import type { Metadata, Viewport } from "next";
import { Geist_Mono, Vazirmatn } from "next/font/google";

import { Providers } from "@/components/providers";

import "./globals.css";

const sans = Vazirmatn({ variable: "--font-sans", subsets: ["arabic", "latin"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "پنل بوتانی", template: "%s · پنل بوتانی" },
  description: "مدیریت درس‌ها و افراد اپ بوتانی",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f8f0" },
    { media: "(prefers-color-scheme: dark)", color: "#07120c" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fa" dir="rtl" className={`${sans.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
