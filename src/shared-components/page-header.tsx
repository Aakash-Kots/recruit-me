import type { ReactNode } from "react";
import { cn } from "@/lib/helpers/common/cn";
import type { PageHeaderStatus } from "@/lib/types/page-header";
import { StatusDot } from "@/shared-components/status-dot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PageHeaderProps = {
  title: string;
  /** Quiet text set on the title's baseline, after it. */
  titleSuffix?: ReactNode;
  leading?: ReactNode;
  /** Leads the meta line as a tone dot and label. */
  status?: PageHeaderStatus;
  meta?: ReactNode;
  /** Free text under the meta line, clamped to one line; null or empty renders nothing. */
  description?: string | null;
  /** Glass icon buttons, kept on the title line. */
  actions?: ReactNode;
  /** A tab strip under the title row, sitting on the header's bottom border. */
  tabs?: ReactNode;
  /** Whether a rule closes the header off from the page below; on by default. */
  divider?: boolean;
};

type PageHeaderMetaLineProps = {
  status: PageHeaderStatus | undefined;
  meta: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PageHeaderMetaLine({ status, meta }: PageHeaderMetaLineProps) {
  if (status === undefined && meta === undefined) return null;

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {status === undefined ? null : <StatusDot tone={status.tone} label={status.label} />}
      {status === undefined || meta === undefined ? null : <span aria-hidden>·</span>}
      {meta}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The title band at the top of a page: title and icon actions on one line, then status, metadata and a description. */
export function PageHeader({
  title,
  titleSuffix,
  leading,
  status,
  meta,
  description,
  actions,
  tabs,
  divider = true,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3",
        divider && "border-b border-border",
        divider && tabs === undefined && "pb-4",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {leading}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="min-w-0 truncate text-[1.75rem] leading-tight font-semibold tracking-tight">
                {title}
              </h1>
              {titleSuffix}
            </div>
            {actions === undefined ? null : (
              <div className="flex shrink-0 items-center gap-2">{actions}</div>
            )}
          </div>
          <PageHeaderMetaLine status={status} meta={meta} />
          {description === undefined || description === null || description.length === 0 ? null : (
            <p title={description} className="text-muted-foreground line-clamp-1 text-sm">
              {description}
            </p>
          )}
        </div>
      </div>
      {tabs}
    </header>
  );
}
