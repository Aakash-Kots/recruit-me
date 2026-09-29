import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { TourTarget } from "@/lib/enums/onboarding";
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
        tourId: TourTarget.NavGithub,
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
        tourId: TourTarget.NavAssessments,
        match: { type: AppNavMatch.Prefix, prefixes: [AppRoute.Assessments] },
      },
      {
        label: "Agentic profile",
        href: AppRoute.AgenticProfile,
        icon: AppNavIcon.AgenticProfile,
        match: {
          type: AppNavMatch.Prefix,
          prefixes: [AppRoute.AgenticProfile],
        },
      },
    ],
  },
];

// Only reached when the router lands back where it started (a redirect home),
// which never changes the pathname that normally ends a pending navigation.
/** How long the shell shows a destination skeleton before giving the page back. */
export const PENDING_NAVIGATION_TIMEOUT_MS = 15_000;
