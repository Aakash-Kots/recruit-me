"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { Theme } from "@/lib/enums/theme";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const THEME_OPTIONS: readonly SegmentedControlOption<Theme>[] = [
  { value: Theme.System, label: "System" },
  { value: Theme.Light, label: "Light" },
  { value: Theme.Dark, label: "Dark" },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The stored theme lives in localStorage and is unknowable during SSR, so the
// control renders unselected and disabled until the client has mounted.
/** Switches the kit preview between System, Light and Dark. */
export function KitThemeSelector() {
  const { theme, setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => setIsMounted(true), []);

  return (
    <SegmentedControl
      selection={SegmentedControlSelection.Single}
      ariaLabel="Theme"
      value={isMounted ? (THEME_OPTIONS.find((option) => option.value === theme)?.value ?? null) : null}
      onValueChange={setTheme}
      isDisabled={!isMounted}
      options={THEME_OPTIONS}
    />
  );
}
