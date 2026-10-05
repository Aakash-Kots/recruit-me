import { describe, expect, test } from "vitest";
import { WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS } from "@/lib/constants/workbench";
import { correctEventOccurredAt } from "@/lib/helpers/capture/correct-event-occurred-at";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCEPTED_AT = new Date("2026-09-10T09:00:00.000Z");
const RECEIVED_AT = new Date("2026-09-10T12:00:00.000Z");
const TEN_MINUTES_MS = 10 * 60 * 1000;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("correctEventOccurredAt", () => {
  test("a client ten minutes fast is shifted back onto the server's clock", () => {
    const sentAt = new Date(RECEIVED_AT.getTime() + TEN_MINUTES_MS);
    const occurredAt = new Date(sentAt.getTime() - 5_000);

    expect(
      correctEventOccurredAt({
        occurredAt,
        sentAt,
        receivedAt: RECEIVED_AT,
        acceptedAt: ACCEPTED_AT,
      }),
    ).toEqual(new Date(RECEIVED_AT.getTime() - 5_000));
  });

  test("skew under the threshold is treated as network latency and ignored", () => {
    const sentAt = new Date(
      RECEIVED_AT.getTime() - (WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS - 1),
    );
    const occurredAt = new Date(sentAt.getTime() - 5_000);

    expect(
      correctEventOccurredAt({
        occurredAt,
        sentAt,
        receivedAt: RECEIVED_AT,
        acceptedAt: ACCEPTED_AT,
      }),
    ).toEqual(occurredAt);
  });

  test("an event after the batch arrived is clamped to its arrival", () => {
    const occurredAt = new Date(RECEIVED_AT.getTime() + 60_000);

    expect(
      correctEventOccurredAt({
        occurredAt,
        sentAt: RECEIVED_AT,
        receivedAt: RECEIVED_AT,
        acceptedAt: ACCEPTED_AT,
      }),
    ).toEqual(RECEIVED_AT);
  });

  test("an event before acceptance is clamped to acceptance", () => {
    const occurredAt = new Date(ACCEPTED_AT.getTime() - 60_000);

    expect(
      correctEventOccurredAt({
        occurredAt,
        sentAt: RECEIVED_AT,
        receivedAt: RECEIVED_AT,
        acceptedAt: ACCEPTED_AT,
      }),
    ).toEqual(ACCEPTED_AT);
  });

  test("a skewed batch keeps its internal order", () => {
    const sentAt = new Date(RECEIVED_AT.getTime() + TEN_MINUTES_MS);
    const corrected = [30_000, 20_000, 10_000].map((ageMs) =>
      correctEventOccurredAt({
        occurredAt: new Date(sentAt.getTime() - ageMs),
        sentAt,
        receivedAt: RECEIVED_AT,
        acceptedAt: ACCEPTED_AT,
      }).getTime(),
    );

    expect(corrected).toEqual(
      corrected.toSorted((left, right) => left - right),
    );
    expect(new Set(corrected).size).toBe(3);
  });
});
