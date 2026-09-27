import { describe, expect, test } from "vitest";
import { formatCohortTurnaround } from "@/lib/helpers/assessments/format-cohort-turnaround";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_HOUR = 3_600_000;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatCohortTurnaround", () => {
  test("reads in hours below two days", () => {
    expect(formatCohortTurnaround(18.5 * MS_PER_HOUR)).toBe("18.5 hours");
    expect(formatCohortTurnaround(47.9 * MS_PER_HOUR)).toBe("47.9 hours");
  });

  test("reads in days from two days up", () => {
    expect(formatCohortTurnaround(48 * MS_PER_HOUR)).toBe("2.0 days");
    expect(formatCohortTurnaround(57.6 * MS_PER_HOUR)).toBe("2.4 days");
  });
});
