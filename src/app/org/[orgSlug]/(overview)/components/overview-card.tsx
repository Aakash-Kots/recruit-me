import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Card } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OverviewCardProps = {
  title: string;
  icon: Icon;
  count: number;
  /** A quiet link at the far end of the heading line. */
  action?: ReactNode;
  /** A note under the rows, such as how many were left out. */
  footer?: ReactNode;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One card of the workspace overview: an icon, title and count, then its rows. */
export function OverviewCard({
  title,
  icon: IconComponent,
  count,
  action,
  footer,
  children,
}: OverviewCardProps) {
  return (
    <Card aria-label={title} role="region" className="gap-0 overflow-hidden py-0">
      <div className="border-border flex items-center justify-between gap-4 border-b px-5 py-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="bg-accent text-accent-foreground border-border flex size-8 shrink-0 items-center justify-center rounded-lg border"
          >
            <IconComponent weight="duotone" className="size-4.5" />
          </span>
          <h2 className="text-base font-semibold">{title}</h2>
          <span className="bg-muted text-muted-foreground min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-medium tabular-nums">
            {count}
          </span>
        </div>
        {action}
      </div>
      <div className="flex-1">{children}</div>
      {footer === undefined ? null : (
        <div className="border-border text-muted-foreground border-t px-5 py-3 text-xs">
          {footer}
        </div>
      )}
    </Card>
  );
}
