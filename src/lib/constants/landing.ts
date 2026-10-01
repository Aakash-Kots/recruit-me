import { LandingSectionId } from "@/lib/enums/landing";
import type { LandingHeroStat, LandingNavLink } from "@/lib/types/landing";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Anchor links rendered in the landing page navigation and footer. */
export const LANDING_NAV_LINKS: LandingNavLink[] = [
  { sectionId: LandingSectionId.Why, label: "Why" },
  { sectionId: LandingSectionId.HowItWorks, label: "How it works" },
  { sectionId: LandingSectionId.AssessmentTypes, label: "Assessments" },
  { sectionId: LandingSectionId.Evaluation, label: "Evaluation" },
  { sectionId: LandingSectionId.Copilot, label: "Copilot" },
  { sectionId: LandingSectionId.Trust, label: "Trust" },
];

/** Product facts for the hero stat row; deliberately not traction metrics. */
export const LANDING_HERO_STATS: LandingHeroStat[] = [
  { value: 3, label: "evals per submission" },
  { value: 1, label: "private repo per candidate" },
  { value: 1, label: "answer board per candidate" },
  { value: 0, label: "keystrokes logged" },
];
