import { describe, expect, test } from "vitest";
import { formatChunkPeriod } from "@/lib/helpers/chunks/format-chunk-period";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED = new Date("2022-01-01T00:00:00.000Z");
const ENDED = new Date("2024-03-01T00:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatChunkPeriod", () => {
  test("both ends render as a range", () => {
    expect(
      formatChunkPeriod({
        startedOn: STARTED,
        endedOn: ENDED,
        isCurrent: false,
      }),
    ).toBe("Jan 2022 – Mar 2024");
  });

  test("an ongoing role runs to Present", () => {
    expect(
      formatChunkPeriod({ startedOn: STARTED, endedOn: null, isCurrent: true }),
    ).toBe("Jan 2022 – Present");
  });

  test("a start with no end and no flag renders alone", () => {
    expect(
      formatChunkPeriod({ startedOn: STARTED, endedOn: null, isCurrent: false }),
    ).toBe("Jan 2022");
  });

  test("an end with no start renders alone", () => {
    expect(
      formatChunkPeriod({ startedOn: null, endedOn: ENDED, isCurrent: false }),
    ).toBe("Mar 2024");
  });

  test("an undated role has no period at all", () => {
    expect(
      formatChunkPeriod({ startedOn: null, endedOn: null, isCurrent: false }),
    ).toBeNull();
  });

  // A resume saying "2020 – 2022" while the flag says ongoing is a parse
  // artefact, and "Present" would be a lie in the indexed text.
  test("an explicit end date beats a stale isCurrent flag", () => {
    expect(
      formatChunkPeriod({ startedOn: STARTED, endedOn: ENDED, isCurrent: true }),
    ).toBe("Jan 2022 – Mar 2024");
  });
});
