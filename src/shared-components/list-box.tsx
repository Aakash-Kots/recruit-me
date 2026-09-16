import Link from "next/link";
import type { ReactNode } from "react";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { cn } from "@/lib/helpers/common/cn";
import type {
  ListBoxTabButtonItem,
  ListBoxTabItem,
  ListBoxTabLinkItem,
} from "@/lib/types/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBoxProps = {
  children: ReactNode;
};

type ListBoxHeaderProps =
  | {
      variant: ListBoxHeaderVariant.Title;
      title: string;
      count?: number;
      actions?: ReactNode;
    }
  | {
      variant: ListBoxHeaderVariant.Custom;
      children: ReactNode;
    };

type ListBoxRowsProps = {
  children: ReactNode;
};

type ListBoxRowProps = {
  children: ReactNode;
  isInteractive?: boolean;
};

type ListBoxFooterProps = {
  children: ReactNode;
};

type ListBoxHeaderRowProps = {
  children: ReactNode;
};

type ListBoxTabsProps = {
  items: ListBoxTabItem[];
};

type ListBoxTabLinkProps = {
  item: ListBoxTabLinkItem;
};

type ListBoxTabButtonProps = {
  item: ListBoxTabButtonItem;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LIST_BOX_TAB_CLASSES = "focus-visible:ring-ring/50 flex items-center gap-1.5 rounded-sm outline-none focus-visible:ring-[3px]";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ListBoxHeaderRow({ children }: ListBoxHeaderRowProps) {
  return (
    <div className="border-border bg-muted/50 dark:bg-card flex min-h-11 items-center justify-between gap-3 border-b px-4 py-1.5">
      {children}
    </div>
  );
}

function ListBoxTabLink({ item }: ListBoxTabLinkProps) {
  const IconComponent = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={item.isActive ? "page" : undefined}
      className={cn(
        LIST_BOX_TAB_CLASSES,
        "cursor-pointer",
        item.isActive ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <IconComponent aria-hidden className="size-4" />
      {item.count === undefined ? item.label : `${item.count} ${item.label}`}
    </Link>
  );
}

function ListBoxTabButton({ item }: ListBoxTabButtonProps) {
  const IconComponent = item.icon;
  return (
    <button
      type="button"
      aria-pressed={item.isActive}
      onClick={item.onSelect}
      className={cn(
        LIST_BOX_TAB_CLASSES,
        "cursor-pointer",
        item.isActive ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <IconComponent aria-hidden className="size-4" />
      {item.count === undefined ? item.label : `${item.count} ${item.label}`}
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The bordered container for a list box: header, rows, and footer clip to its corners. */
export function ListBox({ children }: ListBoxProps) {
  return (
    <div className="border-border bg-background overflow-hidden rounded-md border">
      {children}
    </div>
  );
}

/** The list box header: a title with an optional count and actions, or custom content. */
export function ListBoxHeader(props: ListBoxHeaderProps) {
  if (props.variant === ListBoxHeaderVariant.Custom) {
    return <ListBoxHeaderRow>{props.children}</ListBoxHeaderRow>;
  }

  return (
    <ListBoxHeaderRow>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">{props.title}</h2>
        {props.count === undefined ? null : (
          <span className="bg-muted min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
            {props.count}
          </span>
        )}
      </div>
      {props.actions === undefined ? null : props.actions}
    </ListBoxHeaderRow>
  );
}

/** The divided container for a list box's rows. */
export function ListBoxRows({ children }: ListBoxRowsProps) {
  return <div className="divide-border divide-y">{children}</div>;
}

/** One row in a list box, with a hover highlight when it is interactive. */
export function ListBoxRow({ children, isInteractive }: ListBoxRowProps) {
  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", isInteractive && "hover:bg-muted/50")}>
      {children}
    </div>
  );
}

/** The list box footer: a bordered strip for counts, links, or other metadata. */
export function ListBoxFooter({ children }: ListBoxFooterProps) {
  return (
    <div className="border-border text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-4 py-2.5 text-xs">
      {children}
    </div>
  );
}

/** A GitHub-style "N Open / N Closed" tab strip of links or client-side toggles. */
export function ListBoxTabs({ items }: ListBoxTabsProps) {
  return (
    <div className="flex items-center gap-3.5 text-sm">
      {items.map((item) =>
        item.kind === ListBoxTabKind.Link ? (
          <ListBoxTabLink key={item.href} item={item} />
        ) : (
          <ListBoxTabButton key={item.label} item={item} />
        ),
      )}
    </div>
  );
}
