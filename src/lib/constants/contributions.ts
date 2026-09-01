import { ContributionLevel } from "@/lib/enums/contributions";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A Record keyed by a finite enum yields explicit properties, so indexing it
// stays a plain string under noUncheckedIndexedAccess.
/** Maps each intensity bucket to its themed background utility. */
export const CONTRIBUTION_LEVEL_CLASS: Record<ContributionLevel, string> = {
  [ContributionLevel.None]: "bg-contrib-0",
  [ContributionLevel.Low]: "bg-contrib-1",
  [ContributionLevel.Medium]: "bg-contrib-2",
  [ContributionLevel.High]: "bg-contrib-3",
  [ContributionLevel.Highest]: "bg-contrib-4",
};

/** Columns in the grid; matches GitHub's trailing-year window. */
export const CONTRIBUTION_WEEK_COUNT = 53;

/** Rows in the grid, Sunday through Saturday. */
export const CONTRIBUTION_DAYS_PER_WEEK = 7;

/** Total cells rendered in the grid. */
export const CONTRIBUTION_CELL_COUNT =
  CONTRIBUTION_WEEK_COUNT * CONTRIBUTION_DAYS_PER_WEEK;

/** Fixed seed so the landing graph is identical on every render. */
export const CONTRIBUTION_GRAPH_SEED = 20_260_831;

/** Per-cell entrance delay, producing a left-to-right paint. */
export const CONTRIBUTION_CELL_STAGGER_MS = 3.5;

/** How often a single idle cell pulses once the entrance finishes. */
export const CONTRIBUTION_PULSE_INTERVAL_MS = 2_500;

/** Lifetime of one idle pulse; must match the CSS animation duration. */
export const CONTRIBUTION_PULSE_DURATION_MS = 700;
