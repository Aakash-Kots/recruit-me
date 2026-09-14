import { describe, expect, test } from "vitest";
import {
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvitationExpiryInvalidError,
} from "@/lib/errors/assessments";
import { resolveInvitationDeadlines } from "@/lib/helpers/assessments/resolve-invitation-deadlines";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-01-01T00:00:00.000Z");
const TIME_ZONE = "UTC";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveInvitationDeadlines", () => {
  test("rounds a default seven-day request up to the hour", () => {
    const deadlines = resolveInvitationDeadlines({
      requestedExpiresAt: new Date("2026-01-08T00:15:00.000Z"),
      requestedDueAt: null,
      timeZone: TIME_ZONE,
      now: NOW,
    });
    expect(deadlines.expiresAt.toISOString()).toBe("2026-01-08T01:00:00.000Z");
  });

  test("throws when the expiry is below the one-day minimum", () => {
    expect(() =>
      resolveInvitationDeadlines({
        requestedExpiresAt: new Date("2026-01-01T12:00:00.000Z"),
        requestedDueAt: null,
        timeZone: TIME_ZONE,
        now: NOW,
      }),
    ).toThrow(AssessmentInvitationExpiryInvalidError);
  });

  test("throws when the expiry is past the thirty-day maximum", () => {
    expect(() =>
      resolveInvitationDeadlines({
        requestedExpiresAt: new Date("2026-02-01T00:00:00.000Z"),
        requestedDueAt: null,
        timeZone: TIME_ZONE,
        now: NOW,
      }),
    ).toThrow(AssessmentInvitationExpiryInvalidError);
  });

  test("passes when the expiry lands exactly on the rounded thirty-day bound", () => {
    const deadlines = resolveInvitationDeadlines({
      requestedExpiresAt: new Date("2026-01-31T00:00:00.000Z"),
      requestedDueAt: null,
      timeZone: TIME_ZONE,
      now: NOW,
    });
    expect(deadlines.expiresAt.toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });

  test("throws when the requested expiry has already passed", () => {
    expect(() =>
      resolveInvitationDeadlines({
        requestedExpiresAt: new Date("2025-12-31T22:00:00.000Z"),
        requestedDueAt: null,
        timeZone: TIME_ZONE,
        now: NOW,
      }),
    ).toThrow(AssessmentInvitationExpiryInvalidError);
  });

  test("passes when a pinned due date rounds to the same hour as the expiry", () => {
    const deadlines = resolveInvitationDeadlines({
      requestedExpiresAt: new Date("2026-01-08T00:15:00.000Z"),
      requestedDueAt: new Date("2026-01-08T00:45:00.000Z"),
      timeZone: TIME_ZONE,
      now: NOW,
    });
    expect(deadlines.expiresAt.toISOString()).toBe("2026-01-08T01:00:00.000Z");
    expect(deadlines.dueAt?.toISOString()).toBe("2026-01-08T01:00:00.000Z");
  });

  test("throws when the pinned due date rounds to before the expiry", () => {
    expect(() =>
      resolveInvitationDeadlines({
        requestedExpiresAt: new Date("2026-01-08T00:45:00.000Z"),
        requestedDueAt: new Date("2026-01-07T23:30:00.000Z"),
        timeZone: TIME_ZONE,
        now: NOW,
      }),
    ).toThrow(AssessmentDueBeforeInvitationExpiryError);
  });

  test("passes when raw due precedes raw expiry but both round to the same hour", () => {
    const deadlines = resolveInvitationDeadlines({
      requestedExpiresAt: new Date("2026-01-08T00:45:00.000Z"),
      requestedDueAt: new Date("2026-01-08T00:20:00.000Z"),
      timeZone: TIME_ZONE,
      now: NOW,
    });
    expect(deadlines.dueAt?.toISOString()).toBe(
      deadlines.expiresAt.toISOString(),
    );
  });

  test("keeps a null due date null", () => {
    const deadlines = resolveInvitationDeadlines({
      requestedExpiresAt: new Date("2026-01-08T00:15:00.000Z"),
      requestedDueAt: null,
      timeZone: TIME_ZONE,
      now: NOW,
    });
    expect(deadlines.dueAt).toBeNull();
  });
});
