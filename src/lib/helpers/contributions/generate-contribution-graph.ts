import { ContributionLevel } from "@/lib/enums/contributions";
import { createSeededRandom } from "@/lib/helpers/common/create-seeded-random";
import {
  CONTRIBUTION_CELL_COUNT,
  CONTRIBUTION_DAYS_PER_WEEK,
} from "@/lib/constants/contributions";
import type {
  ContributionDay,
  ContributionGraphData,
  ContributionMonthLabel,
  GenerateContributionGraphInput,
} from "@/lib/types/contributions";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;
const SATURDAY_INDEX = 6;

const BASE_ACTIVITY_CHANCE = 0.58;
const WEEKEND_ACTIVITY_FACTOR = 0.45;
const MOMENTUM_GAIN = 0.3;
const MOMENTUM_DECAY = 0.45;
const MAX_MOMENTUM = 0.85;
const MAX_DAILY_CONTRIBUTIONS = 17;

// A uniformly random graph reads as fake, so activity follows an authored arc:
// a quiet stretch mid-year, a dense summer, and a recent ramp.
const STORY_SEGMENTS = [
  { startWeek: 14, endWeek: 22, activityMultiplier: 0.34 },
  { startWeek: 30, endWeek: 40, activityMultiplier: 1.5 },
  { startWeek: 46, endWeek: 52, activityMultiplier: 1.28 },
];

const LEVEL_THRESHOLDS = [
  { minimumCount: 13, level: ContributionLevel.Highest },
  { minimumCount: 8, level: ContributionLevel.High },
  { minimumCount: 4, level: ContributionLevel.Medium },
  { minimumCount: 1, level: ContributionLevel.Low },
];

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Snaps back to the most recent Saturday so the grid always ends on a full week. */
function resolveGridEndDate(anchorDate: string): Date {
  const anchor = new Date(`${anchorDate}T00:00:00Z`);
  const daysSinceSaturday = (anchor.getUTCDay() + 1) % CONTRIBUTION_DAYS_PER_WEEK;
  return new Date(anchor.getTime() - daysSinceSaturday * MILLISECONDS_PER_DAY);
}

/** Returns the authored activity multiplier for a column, defaulting to neutral. */
function resolveStoryMultiplier(weekIndex: number): number {
  return (
    STORY_SEGMENTS.find(
      (segment) =>
        weekIndex >= segment.startWeek && weekIndex <= segment.endWeek,
    )?.activityMultiplier ?? 1
  );
}

/** Buckets a raw count into the five-step intensity ramp. */
function resolveContributionLevel(count: number): ContributionLevel {
  return (
    LEVEL_THRESHOLDS.find((threshold) => count >= threshold.minimumCount)
      ?.level ?? ContributionLevel.None
  );
}

/** Emits one label per column where a new month starts. */
function buildMonthLabels(days: ContributionDay[]): ContributionMonthLabel[] {
  return days
    .filter((day) => day.dayOfWeek === 0)
    .reduce<ContributionMonthLabel[]>((labels, day) => {
      const label = MONTH_FORMATTER.format(new Date(`${day.date}T00:00:00Z`));
      if (labels.at(-1)?.label === label) return labels;
      return [...labels, { weekIndex: day.weekIndex, label }];
    }, []);
}

/** Builds a deterministic, lived-in contribution graph for the landing hero. */
export function generateContributionGraph({
  anchorDate,
  seed,
}: GenerateContributionGraphInput): ContributionGraphData {
  const nextRandom = createSeededRandom(seed);
  const endDate = resolveGridEndDate(anchorDate);
  const startTime =
    endDate.getTime() - (CONTRIBUTION_CELL_COUNT - 1) * MILLISECONDS_PER_DAY;

  // Momentum carries streakiness forward, so runs cluster instead of scattering.
  const { days } = Array.from(
    { length: CONTRIBUTION_CELL_COUNT },
    (_unused, cellIndex) => cellIndex,
  ).reduce<{ days: ContributionDay[]; momentum: number }>(
    (accumulator, cellIndex) => {
      const weekIndex = Math.floor(cellIndex / CONTRIBUTION_DAYS_PER_WEEK);
      const dayOfWeek = cellIndex % CONTRIBUTION_DAYS_PER_WEEK;
      const isWeekend = dayOfWeek === 0 || dayOfWeek === SATURDAY_INDEX;

      const propensity =
        BASE_ACTIVITY_CHANCE *
        resolveStoryMultiplier(weekIndex) *
        (isWeekend ? WEEKEND_ACTIVITY_FACTOR : 1) *
        (1 + accumulator.momentum);

      const isActive = nextRandom() < propensity;
      const count = isActive
        ? 1 +
          Math.floor(
            nextRandom() * nextRandom() * propensity * MAX_DAILY_CONTRIBUTIONS,
          )
        : 0;

      const date = new Date(startTime + cellIndex * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

      return {
        days: [
          ...accumulator.days,
          {
            date,
            count,
            level: resolveContributionLevel(count),
            weekIndex,
            dayOfWeek,
          },
        ],
        momentum: isActive
          ? Math.min(MAX_MOMENTUM, accumulator.momentum + MOMENTUM_GAIN)
          : accumulator.momentum * MOMENTUM_DECAY,
      };
    },
    { days: [], momentum: 0 },
  );

  return {
    days,
    monthLabels: buildMonthLabels(days),
    totalContributions: days.reduce((total, day) => total + day.count, 0),
  };
}
