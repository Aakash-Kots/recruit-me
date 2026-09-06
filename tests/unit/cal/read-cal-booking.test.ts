import { describe, expect, test } from "vitest";
import { readCalBooking } from "@/lib/helpers/cal/read-cal-booking";
import { calWebhookEnvelopeSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCalBooking", () => {
  test("reads the nested envelope a booking trigger sends", () => {
    const envelope = calWebhookEnvelopeSchema.parse({
      triggerEvent: "BOOKING_CREATED",
      createdAt: "2026-09-10T13:00:00.000Z",
      payload: {
        uid: "bk_1",
        startTime: "2026-09-10T14:00:00.000Z",
        endTime: "2026-09-10T14:30:00.000Z",
      },
    });

    expect(readCalBooking(envelope)?.uid).toBe("bk_1");
  });

  // MEETING_ENDED puts the booking fields at the top level with no nested
  // payload, and it is the only trigger that sets meetingEndedAt.
  test("reads the flat envelope MEETING_ENDED sends", () => {
    const envelope = calWebhookEnvelopeSchema.parse({
      triggerEvent: "MEETING_ENDED",
      createdAt: "2026-09-10T14:30:00.000Z",
      uid: "bk_1",
      startTime: "2026-09-10T14:00:00.000Z",
      endTime: "2026-09-10T14:30:00.000Z",
    });

    expect(readCalBooking(envelope)?.uid).toBe("bk_1");
  });

  test("returns null when the envelope carries no booking", () => {
    const envelope = calWebhookEnvelopeSchema.parse({
      triggerEvent: "PING",
      payload: { message: "ok" },
    });

    expect(readCalBooking(envelope)).toBeNull();
  });

  // Unknown keys are kept rather than stripped: Cal.com adds fields without
  // notice and a booking somebody will show up to must not be dropped.
  test("keeps fields the schema does not name", () => {
    const envelope = calWebhookEnvelopeSchema.parse({
      triggerEvent: "BOOKING_CREATED",
      payload: {
        uid: "bk_1",
        startTime: "2026-09-10T14:00:00.000Z",
        endTime: "2026-09-10T14:30:00.000Z",
        eventTypeId: 4211,
      },
    });

    expect(readCalBooking(envelope)).toMatchObject({ eventTypeId: 4211 });
  });
});

describe("calWebhookEnvelopeSchema", () => {
  // The outer parse needs only the trigger, so a delivery whose booking body
  // we cannot read is still logged and replayable rather than rejected.
  test("accepts an envelope whose booking body is unreadable", () => {
    const parsed = calWebhookEnvelopeSchema.safeParse({
      triggerEvent: "BOOKING_CREATED",
      payload: { nothing: "useful" },
    });

    expect(parsed.success).toBe(true);
  });

  test("rejects a body with no trigger to route on", () => {
    expect(calWebhookEnvelopeSchema.safeParse({ payload: {} }).success).toBe(
      false,
    );
  });
});
