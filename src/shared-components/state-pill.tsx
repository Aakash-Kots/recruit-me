import type { Icon } from "@phosphor-icons/react";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import type { StatePillTone } from "@/lib/types/status";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StatePillProps = {
  tone: StatePillTone;
  label: string;
  icon?: Icon;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Solid background per tone, for the one headline state in a page header. */
const STATE_PILL_TONE_CLASSES: Record<StatePillTone, string> = {
  [StatusTone.Green]: "bg-primary text-primary-foreground",
  [StatusTone.Purple]: "bg-status-purple-emphasis text-status-emphasis-foreground",
  [StatusTone.Red]: "bg-status-red-emphasis text-status-emphasis-foreground",
  [StatusTone.Gray]: "bg-muted text-foreground",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A solid pill for the one headline state a page header leads with. */
export function StatePill({ tone, label, icon: IconComponent }: StatePillProps) {
  return (
    <Badge
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border-transparent px-3 text-sm font-medium",
        STATE_PILL_TONE_CLASSES[tone],
      )}
    >
      {IconComponent === undefined ? null : (
        <IconComponent aria-hidden className="size-4" />
      )}
      {label}
    </Badge>
  );
}
