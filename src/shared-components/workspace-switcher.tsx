"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CaretUpDown, Check, Plus } from "@phosphor-icons/react";
import { AppShellContext } from "@/lib/enums/app-shell";
import { AvatarSize } from "@/lib/enums/avatar";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppShellAccount } from "@/lib/types/app-shell";
import type {
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/shadcn-components/sidebar";
import { BrandMark } from "@/shared-components/brand-mark";
import { UserAvatar } from "@/shared-components/user-avatar";
import { WorkspaceMark } from "@/shared-components/workspace-mark";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceSwitcherProps =
  | {
      context: AppShellContext.Candidate;
      account: AppShellAccount;
      workspaces: readonly WorkspaceSummary[];
    }
  | {
      context: AppShellContext.Workspace;
      account: AppShellAccount;
      workspaces: readonly WorkspaceSummary[];
      activeWorkspace: WorkspaceContext;
    };

type SwitcherTriggerLabelProps = {
  title: string;
  subtitle: string | null;
};

type SwitcherLinkItemProps = {
  href: string;
  isCurrent: boolean;
  onNavigate: () => void;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SwitcherTriggerLabel({ title, subtitle }: SwitcherTriggerLabelProps) {
  return (
    <span className="grid min-w-0 flex-1 text-left leading-tight">
      <span className="truncate font-semibold">{title}</span>
      {subtitle === null ? null : (
        <span className="text-muted-foreground truncate text-xs">
          {subtitle}
        </span>
      )}
    </span>
  );
}

function SwitcherLinkItem({
  href,
  isCurrent,
  onNavigate,
  children,
}: SwitcherLinkItemProps) {
  const beginNavigation = usePendingNavigationStore((state) => state.begin);

  return (
    <DropdownMenuItem asChild className="cursor-pointer gap-2.5">
      <Link
        href={href}
        aria-current={isCurrent ? "page" : undefined}
        onClick={onNavigate}
        onNavigate={() => beginNavigation(href)}
      >
        {children}
        {isCurrent ? (
          <Check className="text-primary ml-auto" aria-hidden />
        ) : null}
      </Link>
    </DropdownMenuItem>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The sidebar's top menu for moving between the candidate profile and each workspace. */
export function WorkspaceSwitcher(props: WorkspaceSwitcherProps) {
  const { isMobile, open, setOpenMobile } = useSidebar();
  const isCandidate = props.context === AppShellContext.Candidate;
  const activeSlug = isCandidate ? null : props.activeWorkspace.organizationSlug;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent cursor-pointer"
            >
              {isCandidate ? (
                <>
                  <BrandMark hasWordmark={false} />
                  <SwitcherTriggerLabel
                    title="Candidate profile"
                    subtitle={null}
                  />
                </>
              ) : (
                <>
                  <WorkspaceMark
                    name={props.activeWorkspace.organizationName}
                    size={AvatarSize.Sm}
                  />
                  <SwitcherTriggerLabel
                    title={props.activeWorkspace.organizationName}
                    subtitle={props.activeWorkspace.organizationSlug}
                  />
                </>
              )}
              <CaretUpDown className="text-muted-foreground ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
            side={isMobile || open ? "bottom" : "right"}
            align="start"
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
              Switch to
            </DropdownMenuLabel>
            <SwitcherLinkItem
              href={AppRoute.Assessments}
              isCurrent={isCandidate}
              onNavigate={() => setOpenMobile(false)}
            >
              <UserAvatar
                name={props.account.name}
                image={props.account.image}
                size={AvatarSize.Xs}
              />
              <span className="truncate">Your candidate profile</span>
            </SwitcherLinkItem>
            {props.workspaces.length === 0 ? null : <DropdownMenuSeparator />}
            {props.workspaces.map((workspace) => (
              <SwitcherLinkItem
                key={workspace.id}
                href={buildOrgRoute({ slug: workspace.slug })}
                isCurrent={workspace.slug === activeSlug}
                onNavigate={() => setOpenMobile(false)}
              >
                <WorkspaceMark name={workspace.name} size={AvatarSize.Xs} />
                <span className="truncate">{workspace.name}</span>
              </SwitcherLinkItem>
            ))}
            <DropdownMenuSeparator />
            <SwitcherLinkItem
              href={AppRoute.OrgNew}
              isCurrent={false}
              onNavigate={() => setOpenMobile(false)}
            >
              <Plus aria-hidden />
              <span>Create a workspace</span>
            </SwitcherLinkItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
