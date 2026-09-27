"use client";

import { motion, type Transition, useReducedMotion } from "motion/react";
import { useId } from "react";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import { cn } from "@/lib/helpers/common/cn";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SegmentedControlBaseProps<T extends string> = {
  options: readonly SegmentedControlOption<T>[];
  ariaLabel: string;
  size?: SegmentedControlSize;
  isDisabled?: boolean;
  /** Stretches the track across its container, splitting it evenly between options. */
  isFullWidth?: boolean;
};

type SegmentedControlSingleProps<T extends string> = {
  selection: SegmentedControlSelection.Single;
  /** Null draws no thumb, for a value not yet known on the client. */
  value: T | null;
  onValueChange: (value: T) => void;
};

type SegmentedControlMultipleProps<T extends string> = {
  selection: SegmentedControlSelection.Multiple;
  value: readonly T[];
  onValueChange: (values: T[]) => void;
};

type SegmentedControlProps<T extends string> = SegmentedControlBaseProps<T> &
  (SegmentedControlSingleProps<T> | SegmentedControlMultipleProps<T>);

type SegmentedControlThumbProps = {
  /** Shared across a single-choice control's items so the thumb slides between them. */
  layoutId?: string;
};

type SegmentedControlCountProps = {
  count: number;
  isSelected: boolean;
};

type SegmentedControlItemProps<T extends string> = {
  option: SegmentedControlOption<T>;
  size: SegmentedControlSize;
  isSelected: boolean;
  thumbLayoutId?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TRACK_SIZE_CLASSES: Record<SegmentedControlSize, string> = {
  [SegmentedControlSize.Sm]: "h-8",
  [SegmentedControlSize.Md]: "h-9",
  [SegmentedControlSize.Lg]: "h-10",
};

const ITEM_SIZE_CLASSES: Record<SegmentedControlSize, string> = {
  [SegmentedControlSize.Sm]: "px-2 text-xs",
  [SegmentedControlSize.Md]: "px-3 text-sm",
  [SegmentedControlSize.Lg]: "px-4 text-sm",
};

const ICON_SIZE_CLASSES: Record<SegmentedControlSize, string> = {
  [SegmentedControlSize.Sm]: "size-3.5",
  [SegmentedControlSize.Md]: "size-4",
  [SegmentedControlSize.Lg]: "size-4",
};

const THUMB_TRANSITION: Transition = { type: "spring", bounce: 0.15, duration: 0.3 };

const REDUCED_MOTION_TRANSITION: Transition = { duration: 0 };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SegmentedControlThumb({ layoutId }: SegmentedControlThumbProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.span
      aria-hidden
      layoutId={layoutId}
      transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : THUMB_TRANSITION}
      // Motion only corrects a style-set radius for the slide's scale, so a class
      // radius would stretch while the thumb moves between options of unequal width.
      style={{ borderRadius: 9 }}
      className="bg-segment-thumb border-border inset-shadow-card-highlight absolute inset-0 border shadow-xs inset-shadow-2xs"
    />
  );
}

// A fixed chip in both states, so the width holds still as the thumb moves.
function SegmentedControlCount({ count, isSelected }: SegmentedControlCountProps) {
  return (
    <span
      className={cn(
        "min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums",
        isSelected ? "bg-accent text-accent-foreground" : "text-muted-foreground",
      )}
    >
      {count}
    </span>
  );
}

// The shadcn hover and on-state fills are cleared so the thumb alone marks the choice.
function SegmentedControlItem<T extends string>({
  option,
  size,
  isSelected,
  thumbLayoutId,
}: SegmentedControlItemProps<T>) {
  const OptionIcon = option.icon;

  return (
    <ToggleGroupItem
      value={option.value}
      className={cn(
        "text-muted-foreground hover:text-foreground data-[state=on]:text-foreground relative h-full cursor-pointer rounded-[9px] hover:bg-transparent data-[state=on]:bg-transparent",
        ITEM_SIZE_CLASSES[size],
      )}
    >
      {isSelected && <SegmentedControlThumb layoutId={thumbLayoutId} />}
      <span className="relative inline-flex items-center gap-1.5">
        {OptionIcon !== undefined && (
          <OptionIcon aria-hidden className={ICON_SIZE_CLASSES[size]} />
        )}
        {option.label}
        {option.count !== undefined && (
          <SegmentedControlCount count={option.count} isSelected={isSelected} />
        )}
      </span>
    </ToggleGroupItem>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Radix reports "" when a single choice's pressed item is pressed again, and plain
// strings otherwise; only values found among the options reach the caller.
/** A sunken track of options with a raised thumb on the chosen one, sliding between them. */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const {
    options,
    ariaLabel,
    size = SegmentedControlSize.Md,
    isDisabled = false,
    isFullWidth = false,
  } = props;
  const layoutId = useId();
  const isSingle = props.selection === SegmentedControlSelection.Single;
  const selectedValues: readonly T[] = isSingle
    ? props.value === null
      ? []
      : [props.value]
    : props.value;

  const trackClassName = cn(
    "bg-segment-track border-border rounded-[12px] border p-0.5",
    TRACK_SIZE_CLASSES[size],
    isFullWidth && "grid w-full auto-cols-fr grid-flow-col",
  );
  const items = options.map((option) => (
    <SegmentedControlItem
      key={option.value}
      option={option}
      size={size}
      isSelected={selectedValues.includes(option.value)}
      thumbLayoutId={isSingle ? layoutId : undefined}
    />
  ));

  if (props.selection === SegmentedControlSelection.Single) {
    const { onValueChange } = props;
    return (
      <ToggleGroup
        type="single"
        spacing={0.5}
        value={props.value ?? ""}
        onValueChange={(raw) => {
          const next = options.find((option) => option.value === raw);
          if (next !== undefined) onValueChange(next.value);
        }}
        disabled={isDisabled}
        aria-label={ariaLabel}
        className={trackClassName}
      >
        {items}
      </ToggleGroup>
    );
  }

  const { onValueChange } = props;
  return (
    <ToggleGroup
      type="multiple"
      spacing={0.5}
      value={[...props.value]}
      onValueChange={(raws) =>
        onValueChange(
          options
            .filter((option) => raws.includes(option.value))
            .map((option) => option.value),
        )
      }
      disabled={isDisabled}
      aria-label={ariaLabel}
      className={trackClassName}
    >
      {items}
    </ToggleGroup>
  );
}
