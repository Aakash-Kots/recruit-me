import { describe, expect, test } from "vitest";
import { CalWebhookEvent } from "@/lib/enums/cal";
import { toCalWebhookEvent } from "@/lib/helpers/cal/to-cal-webhook-event";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCalWebhookEvent", () => {
  test("reads a trigger this platform acts on", () => {
    expect(toCalWebhookEvent("BOOKING_CREATED")).toBe(
      CalWebhookEvent.BookingCreated,
    );
  });

  test("reads the flat-envelope trigger", () => {
    expect(toCalWebhookEvent("MEETING_ENDED")).toBe(
      CalWebhookEvent.MeetingEnded,
    );
  });

  test("returns null for a trigger Cal.com added that this build has no opinion about", () => {
    expect(toCalWebhookEvent("RECORDING_READY")).toBeNull();
  });

  test("returns null rather than defaulting for an empty trigger", () => {
    expect(toCalWebhookEvent("")).toBeNull();
  });

  test("does not match on a different case", () => {
    expect(toCalWebhookEvent("booking_created")).toBeNull();
  });
});
