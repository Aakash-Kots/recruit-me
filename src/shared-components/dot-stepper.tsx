"use client";

import { cn } from "@/lib/helpers/common/cn";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DotStepperItem = {
  key: string;
  /** Named on hover and to screen readers only; the dots carry no text. */
  label: string;
};

type DotStepperProps = {
  label: string;
  items: readonly DotStepperItem[];
  currentIndex: number;
  /** The furthest step reached; any step up to it can be jumped to while the current one is valid. */
  reachedIndex: number;
  /** False while the current step has something to fix, which holds every later dot. */
  canGoForward: boolean;
  onSelect: (index: number) => void;
};

type StepDotProps = {
  item: DotStepperItem;
  index: number;
  count: number;
  currentIndex: number;
  isReachable: boolean;
  onSelect: (index: number) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StepDot({
  item,
  index,
  count,
  currentIndex,
  isReachable,
  onSelect,
}: StepDotProps) {
  const isCurrent = index === currentIndex;
  const isDone = index < currentIndex;

  const dot = (
    <button
      type="button"
      disabled={!isReachable || isCurrent}
      aria-current={isCurrent ? "step" : undefined}
      aria-label={`Step ${index + 1} of ${count}: ${item.label}`}
      onClick={() => onSelect(index)}
      className="group focus-visible:ring-ring/50 flex size-6 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px] disabled:cursor-default"
    >
      <span
        aria-hidden
        className={cn(
          "size-2.5 rounded-full border transition-[background-color,border-color,box-shadow] duration-300 motion-reduce:transition-none",
          isCurrent
            ? "border-primary bg-primary ring-primary/20 ring-4"
            : isDone
              ? "border-primary bg-primary group-hover:ring-primary/20 group-hover:ring-4"
              : isReachable
                ? "border-primary group-hover:bg-primary/40"
                : "border-muted-foreground/40",
        )}
      />
    </button>
  );

  if (!isReachable || isCurrent) return dot;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{dot}</TooltipTrigger>
      <TooltipContent side="bottom">{item.label}</TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A row of label-less dots joined by a line: filled for done, ringed for current, hollow for ahead. */
export function DotStepper({
  label,
  items,
  currentIndex,
  reachedIndex,
  canGoForward,
  onSelect,
}: DotStepperProps) {
  return (
    <nav aria-label={label} className="flex justify-center">
      <ol className="flex items-center">
        {items.map((item, index) => (
          <li key={item.key} className="flex items-center">
            {index === 0 ? null : (
              <span
                aria-hidden
                className={cn(
                  "h-px w-8 transition-colors duration-300 motion-reduce:transition-none sm:w-14",
                  index <= currentIndex ? "bg-primary" : "bg-border",
                )}
              />
            )}
            <StepDot
              item={item}
              index={index}
              count={items.length}
              currentIndex={currentIndex}
              isReachable={
                index < currentIndex || (index <= reachedIndex && canGoForward)
              }
              onSelect={onSelect}
            />
          </li>
        ))}
      </ol>
    </nav>
  );
}
