import { describe, expect, test } from "vitest";
import { BOOKING_INVITE_MAX_BOOKINGS } from "@/lib/constants/integrations";
import { CallBookingInviteStatus } from "@/lib/enums/calls";
import { toBookingInviteStatus } from "@/lib/helpers/cal/to-booking-invite-status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-10T12:00:00.000Z");

const NEXT_WEEK = new Date("2026-09-17T12:00:00.000Z");

const LAST_WEEK = new Date("2026-09-03T12:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toBookingInviteStatus", () => {
  test("an unspent, unexpired link is active", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: null,
        expiresAt: NEXT_WEEK,
        bookingCount: 0,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Active);
  });

  // Deliberately still resolvable rather than closed: a later reschedule of
  // that booking has to land on the same lead.
  test("a link that has been booked once is still active", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: null,
        expiresAt: NEXT_WEEK,
        bookingCount: 1,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Active);
  });

  test("revocation wins over a link that would otherwise be active", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: LAST_WEEK,
        expiresAt: NEXT_WEEK,
        bookingCount: 0,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Revoked);
  });

  test("a lapsed link is expired", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: null,
        expiresAt: LAST_WEEK,
        bookingCount: 0,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Expired);
  });

  test("expiry is inclusive of the instant it lands on", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: null,
        expiresAt: NOW,
        bookingCount: 0,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Expired);
  });

  test("a link at its booking limit is expired", () => {
    expect(
      toBookingInviteStatus({
        revokedAt: null,
        expiresAt: NEXT_WEEK,
        bookingCount: BOOKING_INVITE_MAX_BOOKINGS,
        now: NOW,
      }),
    ).toBe(CallBookingInviteStatus.Expired);
  });
});
