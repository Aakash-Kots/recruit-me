"use client";

import Link from "next/link";
import { Fragment } from "react";
import { cn } from "@/lib/helpers/common/cn";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem as BreadcrumbListItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shadcn-components/breadcrumb";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BreadcrumbTrailProps = {
  items: readonly BreadcrumbItem[];
};

type BreadcrumbCrumbProps = {
  item: BreadcrumbItem;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Trails longer than this collapse their middle crumbs below the md breakpoint. */
const BREADCRUMB_COLLAPSE_THRESHOLD = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BreadcrumbCrumb({ item }: BreadcrumbCrumbProps) {
  const beginNavigation = usePendingNavigationStore((state) => state.begin);

  if (item.href === null) {
    return (
      <BreadcrumbPage className="max-w-64 truncate px-1.5 py-1 font-semibold">
        {item.label}
      </BreadcrumbPage>
    );
  }

  const { href } = item;
  return (
    <BreadcrumbLink asChild className="max-w-48 truncate rounded-md px-1.5 py-1 text-foreground hover:bg-muted">
      <Link href={href} onNavigate={() => beginNavigation(href)}>
        {item.label}
      </Link>
    </BreadcrumbLink>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Beyond three crumbs the middle ones collapse into an ellipsis on narrow
// screens; each keeps its own preceding separator so only one separator ever
// shows between two visible crumbs at a given breakpoint.
/** A page's breadcrumb trail, collapsing middle crumbs into an ellipsis below the md breakpoint. */
export function BreadcrumbTrail({ items }: BreadcrumbTrailProps) {
  const firstItem = items[0];
  if (firstItem === undefined) return null;

  const lastItem = items.length > 1 ? items[items.length - 1] : undefined;
  const middleItems = items.slice(1, -1);
  const isCollapsible = items.length > BREADCRUMB_COLLAPSE_THRESHOLD;

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap gap-0.5 text-sm text-foreground sm:gap-0.5">
        <BreadcrumbListItem>
          <BreadcrumbCrumb item={firstItem} />
        </BreadcrumbListItem>

        {!isCollapsible ? null : (
          <>
            <BreadcrumbSeparator className="text-base text-muted-foreground/60 md:hidden">
              /
            </BreadcrumbSeparator>
            <BreadcrumbListItem className="md:hidden">
              <BreadcrumbEllipsis className="size-auto px-1.5" />
            </BreadcrumbListItem>
          </>
        )}

        {middleItems.map((item, index) => (
          <Fragment key={`${index}-${item.label}`}>
            <BreadcrumbSeparator
              className={cn(
                "text-base text-muted-foreground/60",
                isCollapsible && "hidden md:inline-flex",
              )}
            >
              /
            </BreadcrumbSeparator>
            <BreadcrumbListItem className={cn(isCollapsible && "hidden md:inline-flex")}>
              <BreadcrumbCrumb item={item} />
            </BreadcrumbListItem>
          </Fragment>
        ))}

        {lastItem === undefined ? null : (
          <>
            <BreadcrumbSeparator className="text-base text-muted-foreground/60">/</BreadcrumbSeparator>
            <BreadcrumbListItem>
              <BreadcrumbCrumb item={lastItem} />
            </BreadcrumbListItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
