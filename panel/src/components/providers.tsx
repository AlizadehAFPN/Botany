"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

import { DirectionProvider } from "@/components/ui/direction";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Right to left everywhere; light, dark or the system's choice (kept in localStorage). */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <DirectionProvider direction="rtl">
        <TooltipProvider>
          {children}
          <Toaster position="bottom-left" richColors closeButton />
        </TooltipProvider>
      </DirectionProvider>
    </ThemeProvider>
  );
}
