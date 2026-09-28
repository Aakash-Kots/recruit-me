"use client";

import { usePathname } from "next/navigation";
import { useTourAnchor } from "@/hooks/use-tour-anchor";
import { TourTarget } from "@/lib/enums/onboarding";
import { resolveBreadcrumbTrail } from "@/lib/helpers/app-shell/resolve-breadcrumb-trail";
import type { AppNavGroup } from "@/lib/types/app-shell";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { Separator } from "@/shadcn-components/separator";
import { SidebarTrigger, useSidebar } from "@/shadcn-components/sidebar";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
import { useBreadcrumbStore } from "@/stores/breadcrumb-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppShellHeaderProps = {
  navGroups: readonly AppNavGroup[];
  root: BreadcrumbItem | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The sticky bar over every shell page: sidebar trigger and the page's breadcrumb trail. */
export function AppShellHeader({ navGroups, root }: AppShellHeaderProps) {
  const pathname = usePathname();
  const pageTrail = useBreadcrumbStore((state) => state.trail);
  const trail = resolveBreadcrumbTrail({ pathname, navGroups, root, pageTrail });
  const { isMobile } = useSidebar();
  // Only on mobile, where the sidebar's own targets sit in a closed sheet.
  useTourAnchor(isMobile ? TourTarget.SidebarTrigger : undefined);

  return (
    <header className="border-border bg-background sticky top-0 z-10 flex h-13 shrink-0 items-center gap-1.5 border-b pr-5 pl-3">
      <SidebarTrigger className="cursor-pointer" data-tour={TourTarget.SidebarTrigger} />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <BreadcrumbTrail items={trail} />
    </header>
  );
}
