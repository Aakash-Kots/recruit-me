import { describe, expect, test } from "vitest";
import { resolveAcceptedDueAt } from "@/lib/helpers/assessments/resolve-accepted-due-at";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAcceptedDueAt", () => {
  test("returns a pinned due date unchanged", () => {
    const pinnedDueAt = new Date("2026-05-01T12:00:00.000Z");
    expect(
      resolveAcceptedDueAt({
        pinnedDueAt,
        acceptedAt: new Date("2026-01-01T00:00:00.000Z"),
        deadlineDays: 7,
        timeZone: "UTC",
      }),
    ).toEqual(pinnedDueAt);
  });

  test("rounds an unpinned due date up to the hour in UTC", () => {
    const dueAt = resolveAcceptedDueAt({
      pinnedDueAt: null,
      acceptedAt: new Date("2026-01-01T00:30:00.000Z"),
      deadlineDays: 7,
      timeZone: "UTC",
    });
    expect(dueAt.toISOString()).toBe("2026-01-08T01:00:00.000Z");
  });

  test("keeps the wall-clock hour across a New York DST shift", () => {
    // Accepted 2026-03-05 16:20 EST (21:20Z); +7 calendar days lands on 2026-03-12,
    // after the spring-forward, so 16:20 EDT rounds up to 17:00 EDT (21:00Z).
    const dueAt = resolveAcceptedDueAt({
      pinnedDueAt: null,
      acceptedAt: new Date("2026-03-05T21:20:00.000Z"),
      deadlineDays: 7,
      timeZone: "America/New_York",
    });
    expect(dueAt.toISOString()).toBe("2026-03-12T21:00:00.000Z");
  });
});
