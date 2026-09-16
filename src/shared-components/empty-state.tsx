import type { ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EmptyStateProps = {
  icon: Icon;
  title: string;
  description: string;
  action?: ReactNode;
  placement: EmptyStatePlacement;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A centred icon, title, and description for a list box or page with nothing to show. */
export function EmptyState({ icon: IconComponent, title, description, action, placement }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1.5 px-6 py-9 text-center",
        placement === EmptyStatePlacement.Standalone && "border-border rounded-md border border-dashed",
      )}
    >
      <IconComponent aria-hidden className="text-muted-foreground mb-1 size-6" />
      <p className="text-base font-semibold">{title}</p>
      <p className="text-muted-foreground max-w-[42ch] text-sm">{description}</p>
      {action === undefined ? null : <div className="mt-2">{action}</div>}
    </div>
  );
}
