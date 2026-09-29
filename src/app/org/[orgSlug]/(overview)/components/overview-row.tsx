import type { ReactNode } from "react";
import Link from "next/link";
import { OverviewRowKind } from "@/lib/enums/organizations";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OverviewRowContentProps = {
  leading: ReactNode;
  /** The title itself, already a link or plain text. */
  title: ReactNode;
  /** Italic timing set after the title, such as how long it has waited; null for none. */
  aside: string | null;
  /** Overrides the aside's muted colour, to flag a wait that has run long. */
  asideClassName?: string;
  detail: string;
};

type OverviewRowSharedProps = Omit<OverviewRowContentProps, "title"> & {
  title: string;
  href: string;
};

type OverviewRowProps =
  | (OverviewRowSharedProps & { kind: OverviewRowKind.WholeRowLink })
  | (OverviewRowSharedProps & {
      kind: OverviewRowKind.WithAction;
      /** The one button at the row's end. */
      action: ReactNode;
    });

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROW_CLASSES = "hover:bg-muted/40 flex items-center gap-4 px-5 py-4 transition-colors";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OverviewRowContent({ leading, title, aside, asideClassName, detail }: OverviewRowContentProps) {
  return (
    <>
      {leading}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-baseline gap-2">
          {title}
          {aside === null ? null : (
            <span className={cn("text-muted-foreground shrink-0 text-sm italic", asideClassName)}>
              {aside}
            </span>
          )}
        </div>
        <span className="text-muted-foreground truncate text-sm">{detail}</span>
      </div>
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One row of an overview card: avatar, title with its timing, a detail line, and at most one action. */
export function OverviewRow(props: OverviewRowProps) {
  const { leading, title, href, aside, asideClassName, detail } = props;

  if (props.kind === OverviewRowKind.WholeRowLink) {
    return (
      <li>
        <Link
          href={href}
          className={cn(
            ROW_CLASSES,
            "focus-visible:ring-ring/50 cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-inset",
          )}
        >
          <OverviewRowContent
            leading={leading}
            title={<span className="min-w-0 truncate font-semibold">{title}</span>}
            aside={aside}
            asideClassName={asideClassName}
            detail={detail}
          />
        </Link>
      </li>
    );
  }

  return (
    <li className={ROW_CLASSES}>
      <OverviewRowContent
        leading={leading}
        title={
          <Link
            href={href}
            className="focus-visible:ring-ring/50 min-w-0 cursor-pointer truncate rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
          >
            {title}
          </Link>
        }
        aside={aside}
        asideClassName={asideClassName}
        detail={detail}
      />
      <div className="shrink-0">{props.action}</div>
    </li>
  );
}
