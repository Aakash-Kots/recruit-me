import { describe, expect, test, vi } from "vitest";
import { generateContributionGraph } from "@/lib/helpers/contributions/generate-contribution-graph";
import { ContributionLevel } from "@/lib/enums/contributions";
import {
  CONTRIBUTION_CELL_COUNT,
  CONTRIBUTION_GRAPH_SEED,
} from "@/lib/constants/contributions";
import type { ContributionDay } from "@/lib/types/contributions";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIXED_INPUT = {
  anchorDate: "2026-08-31",
  seed: CONTRIBUTION_GRAPH_SEED,
} as const;

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function meanCount(days: ContributionDay[]): number {
  return days.reduce((total, day) => total + day.count, 0) / days.length;
}

function longestRun(
  days: ContributionDay[],
  predicate: (day: ContributionDay) => boolean,
): number {
  return days.reduce<{ longest: number; current: number }>(
    (accumulator, day) => {
      const current = predicate(day) ? accumulator.current + 1 : 0;
      return { longest: Math.max(accumulator.longest, current), current };
    },
    { longest: 0, current: 0 },
  ).longest;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("generateContributionGraph determinism", () => {
  test("same input produces identical output across calls", () => {
    expect(generateContributionGraph(FIXED_INPUT)).toEqual(
      generateContributionGraph(FIXED_INPUT),
    );
  });

  test("never touches Math.random", () => {
    const spy = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random is forbidden in the render path");
    });

    expect(() => generateContributionGraph(FIXED_INPUT)).not.toThrow();

    spy.mockRestore();
  });

  test("level signature is locked", () => {
    const signature = generateContributionGraph(FIXED_INPUT)
      .days.map((day) => day.level)
      .join("");

    expect(signature).toMatchSnapshot();
  });

  test("a different seed produces a different graph", () => {
    const other = generateContributionGraph({ ...FIXED_INPUT, seed: 12_345 });

    expect(other.days.map((day) => day.level).join("")).not.toBe(
      generateContributionGraph(FIXED_INPUT)
        .days.map((day) => day.level)
        .join(""),
    );
  });

  test("anchors within the same week produce identical output", () => {
    // Both snap back to Saturday 2026-08-29.
    expect(
      generateContributionGraph({ ...FIXED_INPUT, anchorDate: "2026-08-30" }),
    ).toEqual(
      generateContributionGraph({ ...FIXED_INPUT, anchorDate: "2026-09-04" }),
    );
  });
});

describe("generateContributionGraph structure", () => {
  const { days, totalContributions } = generateContributionGraph(FIXED_INPUT);

  test("fills the full grid", () => {
    expect(days).toHaveLength(CONTRIBUTION_CELL_COUNT);
  });

  test("starts on a Sunday and ends on a Saturday", () => {
    expect(days.at(0)?.dayOfWeek).toBe(0);
    expect(days.at(-1)?.dayOfWeek).toBe(6);
  });

  test("dates are strictly consecutive", () => {
    const gaps = days.slice(1).map((day, index) => {
      const previous = days[index];
      if (previous === undefined) return Number.NaN;
      return (
        new Date(`${day.date}T00:00:00Z`).getTime() -
        new Date(`${previous.date}T00:00:00Z`).getTime()
      );
    });

    expect(new Set(gaps)).toEqual(new Set([MILLISECONDS_PER_DAY]));
  });

  test("grid coordinates match array position", () => {
    const mismatched = days.filter(
      (day, index) =>
        day.weekIndex !== Math.floor(index / 7) || day.dayOfWeek !== index % 7,
    );

    expect(mismatched).toEqual([]);
  });

  test("every level is a valid bucket and every count is non-negative", () => {
    const invalid = days.filter(
      (day) =>
        !Object.values(ContributionLevel).includes(day.level) || day.count < 0,
    );

    expect(invalid).toEqual([]);
  });

  test("total equals the sum of daily counts", () => {
    expect(totalContributions).toBe(
      days.reduce((total, day) => total + day.count, 0),
    );
  });

  test("month labels cover the window without repeating consecutively", () => {
    const { monthLabels } = generateContributionGraph(FIXED_INPUT);
    const repeated = monthLabels.filter(
      (label, index) => label.label === monthLabels[index - 1]?.label,
    );

    expect(monthLabels.length).toBeGreaterThanOrEqual(12);
    expect(repeated).toEqual([]);
  });
});

describe("generateContributionGraph looks lived-in", () => {
  const { days, totalContributions } = generateContributionGraph(FIXED_INPUT);

  const weekdays = days.filter(
    (day) => day.dayOfWeek >= 1 && day.dayOfWeek <= 5,
  );
  const weekends = days.filter(
    (day) => day.dayOfWeek === 0 || day.dayOfWeek === 6,
  );
  const overallMean = meanCount(days);

  test("weekends are quieter than weekdays but not dead", () => {
    const ratio = meanCount(weekends) / meanCount(weekdays);

    expect(ratio).toBeGreaterThan(0.2);
    expect(ratio).toBeLessThan(0.6);
  });

  test("the quiet stretch is visible", () => {
    const gap = days.filter(
      (day) => day.weekIndex >= 14 && day.weekIndex <= 22,
    );

    expect(meanCount(gap)).toBeLessThan(overallMean * 0.25);
  });

  test("the busy stretch is visible", () => {
    const sprint = days.filter(
      (day) => day.weekIndex >= 30 && day.weekIndex <= 40,
    );

    expect(meanCount(sprint)).toBeGreaterThan(overallMean);
  });

  test("activity is streaky rather than uniform noise", () => {
    expect(longestRun(days, (day) => day.count === 0)).toBeGreaterThanOrEqual(5);
    expect(longestRun(days, (day) => day.count > 0)).toBeGreaterThanOrEqual(8);
  });

  test("intensity distribution is plausible", () => {
    const shareAtLevel = (level: ContributionLevel) =>
      days.filter((day) => day.level === level).length / days.length;

    expect(shareAtLevel(ContributionLevel.None)).toBeGreaterThan(0.25);
    expect(shareAtLevel(ContributionLevel.None)).toBeLessThan(0.6);
    expect(shareAtLevel(ContributionLevel.Highest)).toBeLessThan(0.08);
  });

  test("total lands in the range the hero copy implies", () => {
    expect(totalContributions).toBeGreaterThan(1_100);
    expect(totalContributions).toBeLessThan(1_400);
  });
});
