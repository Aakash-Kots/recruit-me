import type { ReactNode } from "react";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PageHeaderProps = {
  title: string;
  leading?: ReactNode;
  state?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  /** A tab strip under the title row, sitting on the header's bottom border. */
  tabs?: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The title band at the top of a page, with optional leading art, a state pill, metadata, actions, and tabs. */
export function PageHeader({ title, leading, state, meta, actions, tabs }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-3 border-b border-border", tabs === undefined && "pb-4")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-start gap-3">
          {leading}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{title}</h1>
              {state}
            </div>
            {meta === undefined ? null : <div className="text-sm text-muted-foreground">{meta}</div>}
          </div>
        </div>
        {actions === undefined ? null : (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>
        )}
      </div>
      {tabs}
    </header>
  );
}
