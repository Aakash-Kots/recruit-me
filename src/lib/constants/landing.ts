import { LandingSectionId } from "@/lib/enums/landing";
import type { LandingHeroStat, LandingNavLink } from "@/lib/types/landing";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Anchor links rendered in the landing page navigation. */
export const LANDING_NAV_LINKS: LandingNavLink[] = [
  { sectionId: LandingSectionId.Problem, label: "Why" },
  { sectionId: LandingSectionId.Features, label: "How it works" },
  { sectionId: LandingSectionId.Audiences, label: "Who it's for" },
  { sectionId: LandingSectionId.DemoCapture, label: "Demo capture" },
];

/** Illustrative profile figures for the hero; deliberately not traction metrics. */
export const LANDING_HERO_STATS: LandingHeroStat[] = [
  { value: 34, label: "repositories", suffix: "" },
  { value: 6, label: "languages", suffix: "" },
  { value: 4, label: "live demos", suffix: "" },
  { value: 8, label: "months of signal", suffix: "" },
];
