import { describe, expect, test } from "vitest";
import { RecordingSupport } from "@/lib/enums/assessment-recordings";
import { resolveRecordingSupport } from "@/lib/helpers/assessment-recordings/resolve-recording-support";
import type { ResolveRecordingSupportInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DESKTOP_CHROME: ResolveRecordingSupportInput = {
  hasDisplayMedia: true,
  hasUserMedia: true,
  hasIndexedDb: true,
  mimeType: "video/webm;codecs=vp9,opus",
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  maxTouchPoints: 0,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveRecordingSupport", () => {
  test("a desktop browser with every capability is supported", () => {
    expect(resolveRecordingSupport(DESKTOP_CHROME)).toBe(RecordingSupport.Supported);
  });

  test.each([
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  ])("a phone or tablet is refused as mobile: %s", (userAgent) => {
    expect(resolveRecordingSupport({ ...DESKTOP_CHROME, userAgent })).toBe(
      RecordingSupport.Mobile,
    );
  });

  test("an iPad asking for the desktop site is still mobile", () => {
    expect(resolveRecordingSupport({ ...DESKTOP_CHROME, maxTouchPoints: 5 })).toBe(
      RecordingSupport.Mobile,
    );
  });

  test("mobile wins over missing capabilities", () => {
    expect(
      resolveRecordingSupport({
        ...DESKTOP_CHROME,
        hasDisplayMedia: false,
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148",
      }),
    ).toBe(RecordingSupport.Mobile);
  });

  test.each([
    { name: "screen capture", input: { hasDisplayMedia: false } },
    { name: "mic capture", input: { hasUserMedia: false } },
    { name: "IndexedDB", input: { hasIndexedDb: false } },
    { name: "a recordable format", input: { mimeType: null } },
  ])("a desktop browser without $name is unsupported", ({ input }) => {
    expect(resolveRecordingSupport({ ...DESKTOP_CHROME, ...input })).toBe(
      RecordingSupport.UnsupportedBrowser,
    );
  });
});
