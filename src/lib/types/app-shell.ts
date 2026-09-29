import type { ReactNode } from "react";
import type {
  AppNavIcon,
  AppNavMatch,
  NavVisibilityMode,
} from "@/lib/enums/app-shell";
import type { TourTarget, WorkspaceMilestone } from "@/lib/enums/onboarding";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type {
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The signed-in person shown in the sidebar's account menu. */
export type AppShellAccount = {
  name: string;
  email: string;
  image: string | null;
};

/** How a nav item matches the pathname: its own href exactly, or any listed prefix. */
export type AppNavItemMatch =
  | { type: AppNavMatch.Exact }
  | { type: AppNavMatch.Prefix; prefixes: readonly string[] };

/** One link in the sidebar nav. */
export type AppNavItem = {
  label: string;
  href: string;
  icon: AppNavIcon;
  match: AppNavItemMatch;
  /** The milestone that earns this item a place in a progressive sidebar; omitted means always shown. */
  revealedBy?: WorkspaceMilestone;
  /** Set when the guided tour spotlights this item. */
  tourId?: TourTarget;
};

/** A run of nav items, under a heading when `label` is set. */
export type AppNavGroup = {
  label: string | null;
  items: readonly AppNavItem[];
};

/** Which workspace nav items the sidebar lists: all of them, or only those the reached milestones reveal. */
export type NavVisibility =
  | { type: NavVisibilityMode.All }
  | {
      type: NavVisibilityMode.Progressive;
      milestones: readonly WorkspaceMilestone[];
    };

/** Input to buildWorkspaceNavGroups. */
export type BuildWorkspaceNavGroupsInput = {
  workspace: WorkspaceContext;
  visibility: NavVisibility;
};

/** Input to isMilestoneRevealed. */
export type IsMilestoneRevealedInput = {
  visibility: NavVisibility;
  milestone: WorkspaceMilestone;
};

/** What the shell header needs to work out its breadcrumb trail. */
export type ResolveBreadcrumbTrailInput = {
  pathname: string;
  navGroups: readonly AppNavGroup[];
  root: BreadcrumbItem | null;
  /** Crumbs a page supplied, replacing everything after the root. */
  pageTrail: readonly BreadcrumbItem[] | null;
};

/** One tab in a section's route tab strip; `count` is null when the tab shows none. */
export type SectionTabItem = {
  label: string;
  href: string;
  count: number | null;
};

/** A client navigation still in flight: where it is headed and the pathname it left. */
export type PendingNavigation = {
  pathname: string;
  fromPathname: string;
};

/** Skeletons the shell paints the instant a navigation starts, keyed by destination pathname. */
export type RouteSkeletons = Readonly<Partial<Record<string, ReactNode>>>;

/** Input to buildWorkspaceRouteSkeletons. */
export type BuildWorkspaceRouteSkeletonsInput = {
  workspace: WorkspaceContext;
  workspaces: readonly WorkspaceSummary[];
};
