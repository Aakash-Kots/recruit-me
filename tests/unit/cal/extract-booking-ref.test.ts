import { describe, expect, test } from "vitest";
import { extractBookingRef } from "@/lib/helpers/cal/extract-booking-ref";
import { type CalBookingPayload, calBookingPayloadSchema } from "@/lib/schemas";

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

describe("extractBookingRef", () => {
  test("reads the token from booking metadata", () => {
    const booking = buildBooking({ metadata: { recruitMeRef: "rm_abcdef123" } });

    expect(extractBookingRef(booking)).toBe("rm_abcdef123");
  });

  test("reads the token from a bare booking-question answer", () => {
    const booking = buildBooking({ responses: { recruitMeRef: "rm_abcdef123" } });

    expect(extractBookingRef(booking)).toBe("rm_abcdef123");
  });

  test("reads the token from a labelled booking-question answer", () => {
    const booking = buildBooking({
      responses: { recruitMeRef: { label: "Ref", value: "rm_abcdef123" } },
    });

    expect(extractBookingRef(booking)).toBe("rm_abcdef123");
  });

  // Metadata needs no setup on the workspace's side, so where both arrive the
  // carrier that cannot be misconfigured is the one trusted.
  test("prefers metadata when both carriers arrive", () => {
    const booking = buildBooking({
      metadata: { recruitMeRef: "rm_frommetadata" },
      responses: { recruitMeRef: "rm_fromresponses" },
    });

    expect(extractBookingRef(booking)).toBe("rm_frommetadata");
  });

  test("falls through to responses when metadata holds no token", () => {
    const booking = buildBooking({
      metadata: { videoCallUrl: "https://meet.cal.com/x" },
      responses: { recruitMeRef: "rm_fromresponses" },
    });

    expect(extractBookingRef(booking)).toBe("rm_fromresponses");
  });

  test("returns null for a booking through a raw link", () => {
    expect(extractBookingRef(buildBooking({}))).toBeNull();
  });

  test("rejects an answer that is not one of our tokens", () => {
    const booking = buildBooking({ responses: { recruitMeRef: "yes please" } });

    expect(extractBookingRef(booking)).toBeNull();
  });

  test("rejects a token too short to be one we minted", () => {
    const booking = buildBooking({ metadata: { recruitMeRef: "rm_1" } });

    expect(extractBookingRef(booking)).toBeNull();
  });

  test("rejects a non-string answer rather than coercing it", () => {
    const booking = buildBooking({ metadata: { recruitMeRef: 12345 } });

    expect(extractBookingRef(booking)).toBeNull();
  });
});
