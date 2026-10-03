import { describe, expect, test } from "vitest";
import {
  CaptureEventKind,
  CaptureEventPageDirection,
} from "@/lib/enums/capture";
import { buildCaptureEventLogHref } from "@/lib/helpers/capture/build-capture-event-log-href";
import { captureEventLogSearchParamsSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE = "/org/acme/assessments/asm_1/events";

const NO_FILTER = { streamId: null, kind: null };

const CURSOR = {
  occurredAt: new Date("2026-10-02T09:00:00.000Z"),
  id: "0e25a00a-7805-4586-adbb-462244cdb42e",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCaptureEventLogHref", () => {
  test("no filter on the newest page is the bare events path", () => {
    expect(
      buildCaptureEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: NO_FILTER,
        page: null,
      }),
    ).toBe(BASE);
  });

  test("a stream and kind filter ride the query", () => {
    expect(
      buildCaptureEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: { streamId: "stream_1", kind: CaptureEventKind.HookStop },
        page: null,
      }),
    ).toBe(`${BASE}?stream=stream_1&kind=hook_stop`);
  });

  test("an older page reads back through the search params schema", () => {
    const href = buildCaptureEventLogHref({
      orgSlug: "acme",
      assessmentId: "asm_1",
      filter: NO_FILTER,
      page: { direction: CaptureEventPageDirection.Older, cursor: CURSOR },
    });

    const params = Object.fromEntries(new URL(href, "https://x").searchParams);
    expect(captureEventLogSearchParamsSchema.parse(params)).toEqual({
      stream: null,
      kind: null,
      before: CURSOR,
      after: null,
    });
  });

  test("a newer page uses the after param", () => {
    expect(
      buildCaptureEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: NO_FILTER,
        page: { direction: CaptureEventPageDirection.Newer, cursor: CURSOR },
      }),
    ).toBe(
      `${BASE}?after=${encodeURIComponent(`2026-10-02T09:00:00.000Z_${CURSOR.id}`)}`,
    );
  });

  test("a hand-edited cursor or kind falls back to none", () => {
    expect(
      captureEventLogSearchParamsSchema.parse({
        kind: "nope",
        before: "yesterday_1",
        after: ["a", "b"],
      }),
    ).toEqual({ stream: null, kind: null, before: null, after: null });
  });
});
