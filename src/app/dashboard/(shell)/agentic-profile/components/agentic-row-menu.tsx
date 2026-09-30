"use client";

import { DotsThree, type Icon } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticRowMenuProps = {
  /** Names the row for screen readers, such as the project or machine name. */
  rowLabel: string;
  actionLabel: string;
  actionIcon: Icon;
  onSelect: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Destructive actions sit one click back, so a settled row reads quietly and
// only rows that need a decision show buttons.
/** A row's `⋯` menu holding its one destructive action. */
export function AgenticRowMenu({
  rowLabel,
  actionLabel,
  actionIcon: ActionIcon,
  onSelect,
}: AgenticRowMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`More actions for ${rowLabel}`}
          className="size-8 shrink-0 cursor-pointer"
        >
          <DotsThree aria-hidden weight="bold" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer"
          onSelect={onSelect}
        >
          <ActionIcon aria-hidden />
          {actionLabel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
