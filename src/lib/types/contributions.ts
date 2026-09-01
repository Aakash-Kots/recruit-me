import type { ContributionLevel } from "@/lib/enums/contributions";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A single day cell in the contribution grid. */
export type ContributionDay = {
  date: string;
  count: number;
  level: ContributionLevel;
  weekIndex: number;
  dayOfWeek: number;
};

/** A month name anchored to the grid column where that month begins. */
export type ContributionMonthLabel = {
  weekIndex: number;
  label: string;
};

/** Everything the graph needs to render, generated once on the server. */
export type ContributionGraphData = {
  days: ContributionDay[];
  monthLabels: ContributionMonthLabel[];
  totalContributions: number;
};

/** Inputs that fully determine a generated graph. */
export type GenerateContributionGraphInput = {
  anchorDate: string;
  seed: number;
};
