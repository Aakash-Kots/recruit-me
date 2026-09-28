import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StatusDotProps = {
  tone: StatusTone;
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_DOT_TONE_CLASSES: Record<StatusTone, string> = {
  [StatusTone.Green]: "bg-status-green",
  [StatusTone.Amber]: "bg-status-amber",
  [StatusTone.Purple]: "bg-status-purple",
  [StatusTone.Red]: "bg-status-red",
  [StatusTone.Gray]: "bg-muted-foreground",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A status as a small tone-coloured dot and its label, for inline metadata where a pill is too loud. */
export function StatusDot({ tone, label }: StatusDotProps) {
  return (
    <span className="text-foreground inline-flex items-center gap-1.5 font-medium">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_TONE_CLASSES[tone])} />
      {label}
    </span>
  );
}
