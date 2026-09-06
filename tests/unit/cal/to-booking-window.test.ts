import { describe, expect, test } from "vitest";
import { toBookingWindow } from "@/lib/helpers/cal/to-booking-window";
import type { CalBookingPayload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildBooking(startTime: string, endTime: string): CalBookingPayload {
  return { uid: "abc", startTime, endTime };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toBookingWindow", () => {
  test("reads the start and the length in minutes", () => {
    const window = toBookingWindow(
      buildBooking("2026-09-10T15:00:00.000Z", "2026-09-10T15:30:00.000Z"),
    );

    expect(window?.startsAt.toISOString()).toBe("2026-09-10T15:00:00.000Z");
    expect(window?.durationMinutes).toBe(30);
  });

  test("rounds a length that is not a whole number of minutes", () => {
    const window = toBookingWindow(
      buildBooking("2026-09-10T15:00:00.000Z", "2026-09-10T15:00:50.000Z"),
    );

    expect(window?.durationMinutes).toBe(1);
  });

  test("returns null when the start is not a date", () => {
    expect(
      toBookingWindow(buildBooking("not-a-date", "2026-09-10T15:30:00.000Z")),
    ).toBeNull();
  });

  test("returns null when the end is not a date", () => {
    expect(
      toBookingWindow(buildBooking("2026-09-10T15:00:00.000Z", "nope")),
    ).toBeNull();
  });

  test("returns null when the booking ends before it starts", () => {
    expect(
      toBookingWindow(
        buildBooking("2026-09-10T15:30:00.000Z", "2026-09-10T15:00:00.000Z"),
      ),
    ).toBeNull();
  });

  test("returns null for a zero-length booking", () => {
    expect(
      toBookingWindow(
        buildBooking("2026-09-10T15:00:00.000Z", "2026-09-10T15:00:00.000Z"),
      ),
    ).toBeNull();
  });
});
