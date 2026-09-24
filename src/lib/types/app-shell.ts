import type { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";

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
};

/** A run of nav items, under a heading when `label` is set. */
export type AppNavGroup = {
  label: string | null;
  items: readonly AppNavItem[];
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
