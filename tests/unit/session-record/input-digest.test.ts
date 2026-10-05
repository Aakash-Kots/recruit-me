import { describe, expect, test } from "vitest";
import { CaptureBodyField } from "@/lib/enums/capture";
import { toStreamInputDigest } from "@/lib/helpers/session-record/to-stream-input-digest";
import { toDigestEvent } from "./_session-record-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHA_A = "a".repeat(64);

const SHA_B = "b".repeat(64);

const EVENTS = [toDigestEvent(1), toDigestEvent(2), toDigestEvent(3)];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toStreamInputDigest", () => {
  test("reads only the events up to the projected watermark", async () => {
    const cut = await toStreamInputDigest({
      events: EVENTS,
      projectedEventCount: 2,
    });

    expect(cut).toBe(
      await toStreamInputDigest({
        events: EVENTS.slice(0, 2),
        projectedEventCount: 2,
      }),
    );
    expect(cut).not.toBe(
      await toStreamInputDigest({ events: EVENTS, projectedEventCount: 3 }),
    );
  });

  test("hashes in ingest order, whatever order the events loaded in", async () => {
    expect(
      await toStreamInputDigest({
        events: EVENTS.toReversed(),
        projectedEventCount: 3,
      }),
    ).toBe(
      await toStreamInputDigest({ events: EVENTS, projectedEventCount: 3 }),
    );
  });

  test("ignores the order of an event's body refs", async () => {
    const forward = toDigestEvent(1, {
      bodyRefs: {
        [CaptureBodyField.Prompt]: SHA_A,
        [CaptureBodyField.ToolOutput]: SHA_B,
      },
    });
    const backward = toDigestEvent(1, {
      bodyRefs: {
        [CaptureBodyField.ToolOutput]: SHA_B,
        [CaptureBodyField.Prompt]: SHA_A,
      },
    });

    expect(
      await toStreamInputDigest({ events: [forward], projectedEventCount: 1 }),
    ).toBe(
      await toStreamInputDigest({ events: [backward], projectedEventCount: 1 }),
    );
  });

  test("changes when a body ref or a manifest sha changes", async () => {
    const plain = await toStreamInputDigest({
      events: [toDigestEvent(1)],
      projectedEventCount: 1,
    });
    const withRef = await toStreamInputDigest({
      events: [
        toDigestEvent(1, { bodyRefs: { [CaptureBodyField.Prompt]: SHA_A } }),
      ],
      projectedEventCount: 1,
    });
    const withFile = await toStreamInputDigest({
      events: [
        toDigestEvent(1, {
          files: [
            {
              path: "src/queue.ts",
              previousPath: null,
              beforeSha: SHA_A,
              afterSha: SHA_B,
            },
          ],
        }),
      ],
      projectedEventCount: 1,
    });

    expect(new Set([plain, withRef, withFile]).size).toBe(3);
  });
});
