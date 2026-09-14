"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import { Theme } from "@/lib/enums/theme";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ThemeProviderProps = {
  children: React.ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const THEME_STORAGE_KEY = "recruit-me-theme";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Provides class-based light/dark theming that follows the OS until the user picks one. */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme={Theme.System}
      enableSystem
      disableTransitionOnChange
      storageKey={THEME_STORAGE_KEY}
    >
      {children}
    </NextThemesProvider>
  );
}
