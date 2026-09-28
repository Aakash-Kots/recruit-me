"use client";

import { CaretLeft, CaretRight, Check } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { cn } from "@/lib/helpers/common/cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shadcn-components/tooltip";
import { GlassIconButton } from "@/shared-components/glass-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProgressStepperItem = {
  key: string;
  label: string;
  /** What the step was set to, shown on hover once it is done; null for none. */
  hint: string | null;
};

type ProgressStepperProps = {
  label: string;
  items: readonly ProgressStepperItem[];
  currentIndex: number;
  /** The furthest step reached; any step up to it can be jumped to while the current one is valid. */
  reachedIndex: number;
  /** False while the current step has something to fix, which holds the next arrow. */
  canGoForward: boolean;
  onSelect: (index: number) => void;
  /** Sits after the next arrow, such as a close button. */
  trailing?: ReactNode;
};

type StepLabelProps = {
  item: ProgressStepperItem;
  index: number;
  currentIndex: number;
  isReachable: boolean;
  onSelect: (index: number) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StepLabel({ item, index, currentIndex, isReachable, onSelect }: StepLabelProps) {
  const isCurrent = index === currentIndex;
  const isDone = index < currentIndex;

  const button = (
    <button
      type="button"
      disabled={!isReachable || isCurrent}
      aria-current={isCurrent ? "step" : undefined}
      onClick={() => onSelect(index)}
      className={cn(
        "focus-visible:ring-ring/50 flex max-w-full min-w-0 items-center gap-1.5 rounded-sm text-xs outline-none focus-visible:ring-[3px] disabled:cursor-default",
        isCurrent
          ? "text-foreground font-semibold"
          : isReachable
            ? "text-foreground hover:text-primary cursor-pointer"
            : "text-muted-foreground",
      )}
    >
      {isDone ? (
        <Check aria-hidden weight="bold" className="text-primary size-3 shrink-0" />
      ) : (
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full border",
            isCurrent ? "border-primary bg-primary" : "border-muted-foreground/60",
          )}
        />
      )}
      <span className="truncate">{item.label}</span>
    </button>
  );

  if (!isDone || item.hint === null) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom">{item.hint}</TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The bar and the labels share one middle column so each label sits under its
// own segment; narrow screens drop the labels for a single "Step n of N" line.
/** A horizontal progress bar of steps with icon-only previous and next arrows, and labels to jump back by. */
export function ProgressStepper({
  label,
  items,
  currentIndex,
  reachedIndex,
  canGoForward,
  onSelect,
  trailing,
}: ProgressStepperProps) {
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === items.length - 1;
  const currentItem = items[currentIndex];

  return (
    <nav aria-label={label} className="flex items-start gap-3">
      <GlassIconButton
        variant={GlassIconButtonVariant.Secondary}
        label="Previous step"
        disabled={isFirst}
        onClick={() => onSelect(currentIndex - 1)}
      >
        <CaretLeft aria-hidden />
      </GlassIconButton>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div aria-hidden className="flex h-9 items-center gap-1">
          {items.map((item, index) => (
            <span key={item.key} className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
              <span
                className={cn(
                  "bg-primary block h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
                  index <= currentIndex ? "w-full" : "w-0",
                )}
              />
            </span>
          ))}
        </div>

        <ol className="hidden gap-1 sm:flex">
          {items.map((item, index) => (
            <li key={item.key} className="flex min-w-0 flex-1">
              <StepLabel
                item={item}
                index={index}
                currentIndex={currentIndex}
                isReachable={index < currentIndex || (index <= reachedIndex && canGoForward)}
                onSelect={onSelect}
              />
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground text-xs sm:hidden">
          Step {currentIndex + 1} of {items.length}
          {currentItem === undefined ? null : (
            <>
              {" · "}
              <span className="text-foreground font-medium">{currentItem.label}</span>
            </>
          )}
        </p>
      </div>

      <GlassIconButton
        variant={GlassIconButtonVariant.Secondary}
        label="Next step"
        disabled={isLast || !canGoForward}
        onClick={() => onSelect(currentIndex + 1)}
      >
        <CaretRight aria-hidden />
      </GlassIconButton>
      {trailing}
    </nav>
  );
}
