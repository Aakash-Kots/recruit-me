import type { LandingSectionId } from "@/lib/enums/landing";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A single anchor link in the landing page navigation. */
export type LandingNavLink = {
  sectionId: LandingSectionId;
  label: string;
};

/** A headline figure shown in the hero stat row. */
export type LandingHeroStat = {
  value: number;
  label: string;
  suffix: string;
};
