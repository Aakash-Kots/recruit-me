import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_MIME_CANDIDATES } from "@/lib/constants/assessment-recordings";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickRecordingMimeType", () => {
  test("prefers vp9 when the browser records everything", () => {
    expect(
      pickRecordingMimeType({
        candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
        isTypeSupported: () => true,
      }),
    ).toBe("video/webm;codecs=vp9,opus");
  });

  test("falls back to vp8 when vp9 is unsupported", () => {
    expect(
      pickRecordingMimeType({
        candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
        isTypeSupported: (mimeType) => !mimeType.includes("vp9"),
      }),
    ).toBe("video/webm;codecs=vp8,opus");
  });

  test("falls back to mp4 on a browser that records no webm", () => {
    expect(
      pickRecordingMimeType({
        candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
        isTypeSupported: (mimeType) => mimeType.startsWith("video/mp4"),
      }),
    ).toBe("video/mp4;codecs=avc1,mp4a.40.2");
  });

  test("is null when nothing is supported", () => {
    expect(
      pickRecordingMimeType({
        candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
        isTypeSupported: () => false,
      }),
    ).toBeNull();
  });
});
