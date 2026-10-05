import { describe, expect, test } from "vitest";
import { CAPTURE_LATE_GRACE_MS } from "@/lib/constants/capture";
import { isCaptureIngestOpen } from "@/lib/helpers/capture/is-capture-ingest-open";
import { resolveCaptureIngestCloseAt } from "@/lib/helpers/capture/resolve-capture-ingest-close-at";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENDED_AT = new Date("2026-10-02T12:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCaptureIngestCloseAt", () => {
  test("closes ingest one grace after the scope ended", () => {
    expect(resolveCaptureIngestCloseAt(ENDED_AT).getTime()).toBe(
      ENDED_AT.getTime() + CAPTURE_LATE_GRACE_MS,
    );
  });

  test("is the last instant ingest still accepts an event", () => {
    const closeAt = resolveCaptureIngestCloseAt(ENDED_AT);

    expect(
      isCaptureIngestOpen({
        isLive: false,
        endedAt: ENDED_AT,
        receivedAt: closeAt,
      }),
    ).toBe(true);
    expect(
      isCaptureIngestOpen({
        isLive: false,
        endedAt: ENDED_AT,
        receivedAt: new Date(closeAt.getTime() + 1),
      }),
    ).toBe(false);
  });
});
