"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "@phosphor-icons/react";
import { Theme } from "@/lib/enums/theme";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Switches between light and dark, rendering inert until the stored theme is known. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);

  // The theme lives in localStorage, so it is unknowable during SSR.
  useEffect(() => setIsMounted(true), []);

  const isDark = isMounted && resolvedTheme === Theme.Dark;

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setTheme(isDark ? Theme.Light : Theme.Dark)}
    >
      {isDark ? (
        <Moon weight="fill" className="size-4" />
      ) : (
        <Sun weight="fill" className="size-4" />
      )}
    </Button>
  );
}
