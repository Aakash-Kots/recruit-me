"use client";

import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDots,
  ClipboardText,
  Gear,
  GithubLogo,
  Kanban,
  MagnifyingGlass,
  PaperPlaneTilt,
  UserCircle,
  Users,
} from "@phosphor-icons/react";
import { OrgSwitcher } from "@/app/org/[orgSlug]/components/org-switcher";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";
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
import { SignOutButton } from "@/shared-components/sign-out-button";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgSidebarProps = {
  workspace: WorkspaceContext;
  workspaces: WorkspaceSummary[];
};

type OrgNavItem = {
  href: string;
  label: string;
  icon: Icon;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The sections this viewer may open, in sidebar order. */
function buildNavItems(workspace: WorkspaceContext): OrgNavItem[] {
  const slug = workspace.organizationSlug;
  const items: OrgNavItem[] = [
    {
      href: buildOrgRoute({ slug, section: OrgSection.Pipelines }),
      label: "Pipelines",
      icon: Kanban,
    },
    {
      href: buildOrgRoute({ slug, section: OrgSection.Calls }),
      label: "Calls",
      icon: CalendarDots,
    },
    {
      href: buildOrgRoute({ slug, section: OrgSection.Briefs }),
      label: "Briefs",
      icon: ClipboardText,
    },
    {
      href: buildOrgRoute({ slug, section: OrgSection.Assessments }),
      label: "Assessments",
      icon: PaperPlaneTilt,
    },
    {
      href: buildOrgRoute({ slug, section: OrgSection.Search }),
      label: "Search",
      icon: MagnifyingGlass,
    },
    {
      href: buildOrgRoute({ slug, section: OrgSection.Members }),
      label: "Members",
      icon: Users,
    },
  ];

  if (!ORGANIZATION_MANAGER_ROLES.includes(workspace.role)) return items;
  return [
    ...items,
    {
      href: buildOrgRoute({ slug, section: OrgSection.Settings }),
      label: "Settings",
      icon: Gear,
    },
  ];
}

/** Whether a nav item is the one the current pathname belongs to. */
function isNavItemActive(pathname: string, item: OrgNavItem): boolean {
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace app-shell nav: switcher, sections, and session controls. */
export function OrgSidebar({ workspace, workspaces }: OrgSidebarProps) {
  const pathname = usePathname();
  const navItems = buildNavItems(workspace);

  return (
    <Sidebar>
      <SidebarHeader>
        <Link
          href={buildOrgRoute({ slug: workspace.organizationSlug })}
          className="flex cursor-pointer items-center gap-2 px-2 py-1.5 font-mono text-sm font-semibold tracking-tight"
        >
          <GithubLogo weight="fill" className="text-primary size-5" />
          recruit-me
        </Link>
        <OrgSwitcher
          workspaces={workspaces}
          activeSlug={workspace.organizationSlug}
        />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={isNavItemActive(pathname, item)}
                  >
                    <Link href={item.href} className="cursor-pointer">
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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href={AppRoute.Dashboard} className="cursor-pointer">
                <UserCircle />
                <span>Your candidate profile</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center justify-between gap-2 px-2">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
