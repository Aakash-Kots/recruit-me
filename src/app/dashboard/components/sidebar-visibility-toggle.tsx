"use client";
import { useState } from "react";
import { updateSearchVisibility } from "@/app/dashboard/actions";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SidebarVisibilityToggleProps = {
  isSearchable: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The candidate's search opt-in, sized for the sidebar footer. */
export function SidebarVisibilityToggle({
  isSearchable,
}: SidebarVisibilityToggleProps) {
  const [isVisible, setIsVisible] = useState(isSearchable);

  async function handleVisibilityChanged(nextIsVisible: boolean) {
    // Moved first and rolled back on failure: a switch that waits on a round trip
    // reads as broken, and the only cost of being wrong is one flick back.
    setIsVisible(nextIsVisible);

    const result = await updateSearchVisibility({ isSearchable: nextIsVisible });
    if (!result.ok) {
      setIsVisible(!nextIsVisible);
      return;
    }
    setIsVisible(result.data);
  }

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
      <Label
        htmlFor="sidebar-search-visibility"
        className="text-muted-foreground cursor-pointer text-xs"
      >
        Searchable
      </Label>
      <Switch
        id="sidebar-search-visibility"
        className="cursor-pointer"
        checked={isVisible}
        onCheckedChange={handleVisibilityChanged}
      />
    </div>
  );
}
