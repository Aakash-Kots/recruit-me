import { describe, expect, test } from "vitest";
import { resolveBookingMeetingUrl } from "@/lib/helpers/cal/resolve-booking-meeting-url";
import { type CalBookingPayload, calBookingPayloadSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FALLBACK_URL = "https://cal.com/acme/intro-30";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildBooking(overrides: Record<string, unknown>): CalBookingPayload {
  return calBookingPayloadSchema.parse({
    uid: "bk_1",
    startTime: "2026-09-10T14:00:00.000Z",
    endTime: "2026-09-10T14:30:00.000Z",
    ...overrides,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveBookingMeetingUrl", () => {
  test("prefers the generated video call url", () => {
    const booking = buildBooking({
      videoCallData: { url: "https://meet.cal.com/room-1" },
      location: "https://zoom.us/j/2",
    });

    expect(resolveBookingMeetingUrl({ booking, fallbackUrl: FALLBACK_URL })).toBe(
      "https://meet.cal.com/room-1",
    );
  });

  test("falls back to a location that is itself a link", () => {
    const booking = buildBooking({ location: "https://zoom.us/j/2" });

    expect(resolveBookingMeetingUrl({ booking, fallbackUrl: FALLBACK_URL })).toBe(
      "https://zoom.us/j/2",
    );
  });

  // A phone or in-person booking carries no URL at all, and call.meetingUrl is
  // not null, so the invite's own link is the floor rather than an empty string.
  test("falls back to the invite url for a phone booking", () => {
    const booking = buildBooking({ location: "+1 555 0100" });

    expect(resolveBookingMeetingUrl({ booking, fallbackUrl: FALLBACK_URL })).toBe(
      FALLBACK_URL,
    );
  });

  test("falls back to the invite url for an in-person address", () => {
    const booking = buildBooking({ location: "12 Rue de Rivoli, Paris" });

    expect(resolveBookingMeetingUrl({ booking, fallbackUrl: FALLBACK_URL })).toBe(
      FALLBACK_URL,
    );
  });

  test("refuses a non-https location scheme", () => {
    const booking = buildBooking({ location: "tel:+15550100" });

    expect(resolveBookingMeetingUrl({ booking, fallbackUrl: FALLBACK_URL })).toBe(
      FALLBACK_URL,
    );
  });

  test("falls back when the booking carries no location at all", () => {
    expect(
      resolveBookingMeetingUrl({ booking: buildBooking({}), fallbackUrl: FALLBACK_URL }),
    ).toBe(FALLBACK_URL);
  });
});
