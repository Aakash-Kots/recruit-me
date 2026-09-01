import { describe, expect, test } from "vitest";
import { toResumeDate } from "@/lib/helpers/resume/to-resume-date";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toResumeDate", () => {
  test("a bare year anchors to January so the range still starts somewhere", () => {
    expect(toResumeDate("2022")?.toISOString()).toBe(
      "2022-01-01T00:00:00.000Z",
    );
  });

  test("a year and month anchor to the first of that month", () => {
    expect(toResumeDate("2022-07")?.toISOString()).toBe(
      "2022-07-01T00:00:00.000Z",
    );
  });

  test("a full date is taken as written", () => {
    expect(toResumeDate("2022-07-15")?.toISOString()).toBe(
      "2022-07-15T00:00:00.000Z",
    );
  });

  test("dates are UTC, so a server timezone cannot shift a start year", () => {
    expect(toResumeDate("2022")?.getUTCFullYear()).toBe(2022);
  });

  // The parser is told to emit null rather than guess; honouring that here is
  // what keeps an unknown period from becoming a range evidence is checked against.
  test("an absent date stays absent", () => {
    expect(toResumeDate(null)).toBeNull();
  });

  test("prose a model might emit is rejected rather than guessed at", () => {
    for (const value of ["Present", "Summer 2021", "2021 - 2022", "", "n/a"]) {
      expect(toResumeDate(value)).toBeNull();
    }
  });

  test("an out-of-range month is rejected instead of rolling into the next year", () => {
    expect(toResumeDate("2022-13")).toBeNull();
  });
});
