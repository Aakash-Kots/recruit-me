import type { ReactNode } from "react";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import type { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { MetricReadout } from "@/shared-components/metric-readout";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GlassmorphicCardProps =
  | {
      variant: GlassmorphicCardVariant.Metric;
      label: string;
      value: string;
      detail: string | null;
      /** Colours the value when the number itself is the warning; omitted, it reads neutral. */
      tone?: StatusTone;
    }
  | {
      variant: GlassmorphicCardVariant.Custom;
      children: ReactNode;
    };

type GlassmorphicCardGridProps = {
  columns: 2 | 3 | 4;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GLASSMORPHIC_CARD_GRID_COLUMN_CLASSES: Record<2 | 3 | 4, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The before: line is the sheen along the top edge that makes the translucent
// fill read as glass; like MetricTile, nothing here is clickable.
/** A rounded, frosted card holding one labelled metric or caller-supplied content. */
export function GlassmorphicCard(props: GlassmorphicCardProps) {
  return (
    <div className="border-glass-border bg-glass before:via-glass-highlight relative overflow-hidden rounded-xl border p-4 shadow-sm backdrop-blur-md before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:to-transparent">
      {props.variant === GlassmorphicCardVariant.Metric ? (
        <MetricReadout
          label={props.label}
          value={props.value}
          detail={props.detail}
          tone={props.tone}
        />
      ) : (
        props.children
      )}
    </div>
  );
}

/** A responsive grid of separately framed GlassmorphicCards. */
export function GlassmorphicCardGrid({
  columns,
  children,
}: GlassmorphicCardGridProps) {
  return (
    <div
      className={cn(
        "grid gap-3",
        GLASSMORPHIC_CARD_GRID_COLUMN_CLASSES[columns],
      )}
    >
      {children}
    </div>
  );
}
