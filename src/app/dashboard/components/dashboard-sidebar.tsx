"use client";

import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  GithubLogo,
  MagnifyingGlass,
  UserCircle,
} from "@phosphor-icons/react";
import { SidebarVisibilityToggle } from "@/app/dashboard/components/sidebar-visibility-toggle";
import { SignOutButton } from "@/app/dashboard/components/sign-out-button";
import { AppRoute } from "@/lib/enums/routes";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/shadcn-components/sidebar";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardSidebarProps = {
  isSearchable: boolean;
};

type NavItem = {
  route: AppRoute;
  label: string;
  icon: Icon;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NAV_ITEMS: readonly NavItem[] = [
  { route: AppRoute.Dashboard, label: "Profile", icon: UserCircle },
  { route: AppRoute.Search, label: "Search", icon: MagnifyingGlass },
  { route: AppRoute.Resume, label: "Resume", icon: FileText },
  { route: AppRoute.Github, label: "GitHub", icon: GithubLogo },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Profile owns the bare /dashboard root, so only it matches exactly; the rest
// are prefixes to stay active on nested routes (e.g. a future /resume/[id]).
/** Whether a nav route is the one the current pathname belongs to. */
function isRouteActive(pathname: string, route: AppRoute): boolean {
  if (route === AppRoute.Dashboard) return pathname === route;
  return pathname === route || pathname.startsWith(`${route}/`);
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The dashboard app-shell nav: sections, plus footer session controls. */
export function DashboardSidebar({ isSearchable }: DashboardSidebarProps) {
  const pathname = usePathname();

  return (
    <Sidebar>
      <SidebarHeader>
        <Link
          href={AppRoute.Dashboard}
          className="flex cursor-pointer items-center gap-2 px-2 py-1.5 font-mono text-sm font-semibold tracking-tight"
        >
          <GithubLogo weight="fill" className="text-primary size-5" />
          recruit-me
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.route}>
                  <SidebarMenuButton
                    asChild
                    isActive={isRouteActive(pathname, item.route)}
                  >
                    <Link href={item.route} className="cursor-pointer">
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarVisibilityToggle isSearchable={isSearchable} />
        <div className="flex items-center justify-between gap-2 px-2">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
