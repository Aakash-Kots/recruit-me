import { describe, expect, test } from "vitest";
import { listSleepHops } from "@/lib/helpers/common/list-sleep-hops";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_SLEEP_MS = 7 * DAY_MS - HOUR_MS;
const FROM_AT = new Date("2026-09-01T00:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function expectWellFormedHops(hops: Date[], untilAt: Date): void {
  expect(hops.at(-1)).toEqual(untilAt);
  const instants = [FROM_AT, ...hops].map((hop) => hop.getTime());
  for (const [index, instant] of instants.slice(1).entries()) {
    const previous = instants[index] ?? instant;
    expect(instant).toBeGreaterThan(previous);
    expect(instant - previous).toBeLessThanOrEqual(MAX_SLEEP_MS);
  }
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listSleepHops", () => {
  test("sleeps once for a target inside one hop", () => {
    const untilAt = new Date(FROM_AT.getTime() + DAY_MS);

    expect(
      listSleepHops({ fromAt: FROM_AT, untilAt, maxSleepMs: MAX_SLEEP_MS }),
    ).toEqual([untilAt]);
  });

  test("sleeps once for a target exactly at the cap", () => {
    const untilAt = new Date(FROM_AT.getTime() + MAX_SLEEP_MS);

    expect(
      listSleepHops({ fromAt: FROM_AT, untilAt, maxSleepMs: MAX_SLEEP_MS }),
    ).toEqual([untilAt]);
  });

  test("splits a 30-day target into capped hops ending on it", () => {
    const untilAt = new Date(FROM_AT.getTime() + 30 * DAY_MS);
    const hops = listSleepHops({
      fromAt: FROM_AT,
      untilAt,
      maxSleepMs: MAX_SLEEP_MS,
    });

    expect(hops).toHaveLength(5);
    expectWellFormedHops(hops, untilAt);
  });

  test("returns the target alone when it is already past", () => {
    const untilAt = new Date(FROM_AT.getTime() - HOUR_MS);

    expect(
      listSleepHops({ fromAt: FROM_AT, untilAt, maxSleepMs: MAX_SLEEP_MS }),
    ).toEqual([untilAt]);
  });
});
