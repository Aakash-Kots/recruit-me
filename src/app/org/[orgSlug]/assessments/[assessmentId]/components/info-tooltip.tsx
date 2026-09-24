import { Info } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InfoTooltipProps = {
  /** What the tooltip explains, read out to screen readers on the trigger. */
  subject: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A small info icon that explains a metric or habit on hover or focus. */
export function InfoTooltip({ subject, children }: InfoTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`About ${subject}`}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring cursor-pointer rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <Info aria-hidden className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="flex max-w-64 flex-col gap-1">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
