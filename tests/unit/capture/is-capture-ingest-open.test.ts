import { describe, expect, test } from "vitest";
import { CAPTURE_LATE_GRACE_MS } from "@/lib/constants/capture";
import { isCaptureIngestOpen } from "@/lib/helpers/capture/is-capture-ingest-open";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENDED_AT = new Date("2026-10-02T12:00:00.000Z");

const GRACE_END = ENDED_AT.getTime() + CAPTURE_LATE_GRACE_MS;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isCaptureIngestOpen", () => {
  test("a live subject is open", () => {
    expect(
      isCaptureIngestOpen({
        isLive: true,
        endedAt: null,
        receivedAt: ENDED_AT,
      }),
    ).toBe(true);
  });

  test("an accepted or ready subject that has not ended is closed", () => {
    expect(
      isCaptureIngestOpen({
        isLive: false,
        endedAt: null,
        receivedAt: ENDED_AT,
      }),
    ).toBe(false);
  });

  test("an ended scope stays open through the last millisecond of grace", () => {
    expect(
      isCaptureIngestOpen({
        isLive: false,
        endedAt: ENDED_AT,
        receivedAt: new Date(GRACE_END),
      }),
    ).toBe(true);
  });

  test("an ended scope closes one millisecond after the grace", () => {
    expect(
      isCaptureIngestOpen({
        isLive: false,
        endedAt: ENDED_AT,
        receivedAt: new Date(GRACE_END + 1),
      }),
    ).toBe(false);
  });

  test("a live subject stays open past an older ended_at's grace", () => {
    expect(
      isCaptureIngestOpen({
        isLive: true,
        endedAt: ENDED_AT,
        receivedAt: new Date(GRACE_END + 1),
      }),
    ).toBe(true);
  });
});
