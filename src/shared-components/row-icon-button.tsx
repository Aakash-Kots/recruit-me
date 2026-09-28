"use client";

import type { Icon } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RowIconButtonProps = {
  label: string;
  icon: Icon;
  isDisabled: boolean;
  onClick: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The label doubles as the tooltip, so sighted and screen-reader users are told
// the same thing about a button that has no visible text.
/** A small ghost icon button for a list row's move and remove controls. */
export function RowIconButton({
  label,
  icon: IconComponent,
  isDisabled,
  onClick,
}: RowIconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={isDisabled}
          className="cursor-pointer"
          onClick={onClick}
        >
          <IconComponent aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
