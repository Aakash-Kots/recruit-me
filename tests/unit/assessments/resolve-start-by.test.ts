import { describe, expect, test } from "vitest";
import { resolveStartBy } from "@/lib/helpers/assessments/resolve-start-by";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCEPTED_AT = new Date("2026-09-20T10:15:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveStartBy", () => {
  test("counts a start window from acceptance, rounded up to the hour", () => {
    expect(
      resolveStartBy({
        acceptedAt: ACCEPTED_AT,
        startWindowHours: 72,
        invitationExpiresAt: new Date("2026-09-30T00:00:00.000Z"),
        timeZone: "UTC",
      }).toISOString(),
    ).toBe("2026-09-23T11:00:00.000Z");
  });

  test("uses the invitation expiry when the brief has no window", () => {
    expect(
      resolveStartBy({
        acceptedAt: ACCEPTED_AT,
        startWindowHours: null,
        invitationExpiresAt: new Date("2026-09-27T09:00:00.000Z"),
        timeZone: "UTC",
      }).toISOString(),
    ).toBe("2026-09-27T09:00:00.000Z");
  });

  test("never leaves less than an hour when accepted just before expiry", () => {
    expect(
      resolveStartBy({
        acceptedAt: ACCEPTED_AT,
        startWindowHours: null,
        invitationExpiresAt: new Date("2026-09-20T10:30:00.000Z"),
        timeZone: "UTC",
      }).toISOString(),
    ).toBe("2026-09-20T12:00:00.000Z");
  });

  test("falls back to the one-hour floor with no invitation", () => {
    expect(
      resolveStartBy({
        acceptedAt: ACCEPTED_AT,
        startWindowHours: null,
        invitationExpiresAt: null,
        timeZone: "UTC",
      }).toISOString(),
    ).toBe("2026-09-20T12:00:00.000Z");
  });

  test("rounds in the sender's zone across a spring-forward gap (America/New_York)", () => {
    // 01:30 EST (06:30Z) plus an hour is 03:30 EDT (07:30Z), since 02:xx is
    // skipped; the next whole local hour is 04:00 EDT (08:00Z).
    expect(
      resolveStartBy({
        acceptedAt: new Date("2026-03-08T06:30:00.000Z"),
        startWindowHours: 1,
        invitationExpiresAt: null,
        timeZone: "America/New_York",
      }).toISOString(),
    ).toBe("2026-03-08T08:00:00.000Z");
  });
});
