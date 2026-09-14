"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Theme } from "@/lib/enums/theme";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The stored theme lives in localStorage and is unknowable during SSR, so the
// group renders unselected and disabled until the client has mounted,
// mirroring theme-toggle.tsx's guard.
/** Switches the kit preview between System, Light and Dark. */
export function KitThemeSelector() {
  const { theme, setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => setIsMounted(true), []);

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={isMounted ? (theme ?? "") : ""}
      onValueChange={(value) => {
        if (value !== "") setTheme(value);
      }}
      disabled={!isMounted}
      aria-label="Theme"
    >
      <ToggleGroupItem value={Theme.System}>System</ToggleGroupItem>
      <ToggleGroupItem value={Theme.Light}>Light</ToggleGroupItem>
      <ToggleGroupItem value={Theme.Dark}>Dark</ToggleGroupItem>
    </ToggleGroup>
  );
}
