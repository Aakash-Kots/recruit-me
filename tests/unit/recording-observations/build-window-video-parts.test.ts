import { describe, expect, test } from "vitest";
import { RECORDING_OBSERVATION_FPS } from "@/lib/constants/recording-observations";
import { buildWindowVideoParts } from "@/lib/helpers/recording-observations/build-window-video-parts";
import type { UploadedWindowClip } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLIPS: UploadedWindowClip[] = [
  {
    segmentId: "seg_0",
    fileUri: "https://generativelanguage.googleapis.com/v1beta/files/a",
    mimeType: "video/webm",
    startedAt: new Date("2026-09-28T14:03:10.000Z"),
    endedAt: new Date("2026-09-28T14:04:10.000Z"),
  },
  {
    segmentId: "seg_1",
    fileUri: "https://generativelanguage.googleapis.com/v1beta/files/b",
    mimeType: "video/mp4",
    startedAt: new Date("2026-09-28T14:04:10.000Z"),
    endedAt: new Date("2026-09-28T14:05:10.000Z"),
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWindowVideoParts", () => {
  test("context leads, each clip is labelled before its video, and the answer cue closes", () => {
    const parts = buildWindowVideoParts({ contextText: "<brief>…</brief>", clips: CLIPS });

    expect(parts).toEqual([
      { text: "<brief>…</brief>" },
      { text: "Clip 1 — 14:03:10 to 14:04:10 UTC" },
      {
        fileData: { fileUri: CLIPS[0]?.fileUri, mimeType: "video/webm" },
        videoMetadata: { fps: RECORDING_OBSERVATION_FPS },
      },
      { text: "Clip 2 — 14:04:10 to 14:05:10 UTC" },
      {
        fileData: { fileUri: CLIPS[1]?.fileUri, mimeType: "video/mp4" },
        videoMetadata: { fps: RECORDING_OBSERVATION_FPS },
      },
      { text: "Answer as JSON." },
    ]);
  });

  test("an explicit frame rate overrides production's on every clip", () => {
    const fps = RECORDING_OBSERVATION_FPS + 1;
    const parts = buildWindowVideoParts({
      contextText: "ctx",
      clips: CLIPS,
      fps,
    });

    expect(
      parts.flatMap((part) =>
        part.videoMetadata === undefined ? [] : [part.videoMetadata],
      ),
    ).toEqual([{ fps }, { fps }]);
  });

  test("a window with no clips still carries its context and cue", () => {
    expect(buildWindowVideoParts({ contextText: "ctx", clips: [] })).toEqual([
      { text: "ctx" },
      { text: "Answer as JSON." },
    ]);
  });
});
