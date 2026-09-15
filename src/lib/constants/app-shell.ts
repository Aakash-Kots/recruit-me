import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { AppRoute } from "@/lib/enums/routes";
import type { AppNavGroup } from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Must match SIDEBAR_COOKIE_NAME in src/shadcn-components/sidebar.tsx, which
// writes it; the layouts read it so a collapsed sidebar doesn't flash open.
/** Cookie holding whether the app sidebar was last left open. */
export const SIDEBAR_STATE_COOKIE = "sidebar_state";

/** The candidate side's sidebar nav, in display order. */
export const CANDIDATE_NAV_GROUPS: readonly AppNavGroup[] = [
  {
    label: null,
    items: [
      {
        label: "Overview",
        href: AppRoute.Dashboard,
        icon: AppNavIcon.Overview,
        match: { type: AppNavMatch.Exact },
      },
      {
        label: "GitHub",
        href: AppRoute.Github,
        icon: AppNavIcon.Github,
        match: { type: AppNavMatch.Prefix, prefixes: [AppRoute.Github] },
      },
      {
        label: "Resume",
        href: AppRoute.Resume,
        icon: AppNavIcon.Resume,
        match: { type: AppNavMatch.Prefix, prefixes: [AppRoute.Resume] },
      },
      {
        label: "Assessments",
        href: AppRoute.Assessments,
        icon: AppNavIcon.Assessments,
        match: { type: AppNavMatch.Prefix, prefixes: [AppRoute.Assessments] },
      },
      {
        label: "Calls",
        href: AppRoute.Calls,
        icon: AppNavIcon.Calls,
        match: { type: AppNavMatch.Prefix, prefixes: [AppRoute.Calls] },
      },
    ],
  },
];
