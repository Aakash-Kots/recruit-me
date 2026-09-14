import type { Icon } from "@phosphor-icons/react";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StatusLabelProps = {
  tone: StatusTone;
  label: string;
  icon?: Icon;
  /** Gray only: a muted fill for neutral values that still say something, like a checkable verdict. */
  isFilled?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Gray carries no fill: it marks the absence of a state, not a state of its own.
const STATUS_LABEL_TONE_CLASSES: Record<StatusTone, string> = {
  [StatusTone.Green]: "text-status-green bg-status-green-muted border-status-green/40",
  [StatusTone.Amber]: "text-status-amber bg-status-amber-muted border-status-amber/40",
  [StatusTone.Purple]: "text-status-purple bg-status-purple-muted border-status-purple/40",
  [StatusTone.Red]: "text-status-red bg-status-red-muted border-status-red/40",
  [StatusTone.Gray]: "border-border text-muted-foreground",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** An outlined, tinted pill for a status shown in a list, metadata row, or timeline. */
export function StatusLabel({
  tone,
  label,
  icon: IconComponent,
  isFilled = false,
}: StatusLabelProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5.5 rounded-full px-2 text-xs font-medium",
        STATUS_LABEL_TONE_CLASSES[tone],
        isFilled && tone === StatusTone.Gray && "bg-muted text-foreground",
      )}
    >
      {IconComponent === undefined ? null : (
        <IconComponent aria-hidden className="size-3" />
      )}
      {label}
    </Badge>
  );
}
