"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePendingPathname } from "@/hooks/use-pending-pathname";
import { cn } from "@/lib/helpers/common/cn";
import type { SectionTabItem } from "@/lib/types/app-shell";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SectionTabsProps = {
  label: string;
  items: readonly SectionTabItem[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Each tab is its own route, so these are links rather than Radix tabs, and the
// active one is whichever href is exactly the current path — or the one just
// clicked, while the router is still fetching it.
/** The underlined tab strip under a section's page header, one link per sub-route. */
export function SectionTabs({ label, items }: SectionTabsProps) {
  const currentPathname = usePathname();
  const pathname = usePendingPathname() ?? currentPathname;
  const beginNavigation = usePendingNavigationStore((state) => state.begin);

  return (
    <nav aria-label={label} className="-mb-px flex gap-1 overflow-x-auto">
      {items.map((item) => {
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            onNavigate={() => beginNavigation(item.href)}
            className={cn(
              "focus-visible:ring-ring/50 flex cursor-pointer items-center gap-2 rounded-t-sm border-b-2 px-3 pt-1 pb-2.5 text-sm whitespace-nowrap outline-none focus-visible:ring-[3px]",
              isActive
                ? "border-primary text-foreground font-semibold"
                : "text-muted-foreground hover:text-foreground hover:border-border border-transparent",
            )}
          >
            {item.label}
            {item.count === null ? null : (
              <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
                {item.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
