import { describe, expect, test } from "vitest";
import { ACTIVITY_SNIPPET_MAX_CHARS } from "@/lib/constants/workbench";
import { RecordingMarkerKind } from "@/lib/enums/assessment-recordings";
import { buildRecordingMarkers } from "@/lib/helpers/assessment-recordings/build-recording-markers";
import type { RecordingSpan } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const windowStartMs = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE_MS = 60_000;

function at(minute: number): Date {
  return new Date(windowStartMs + minute * MINUTE_MS);
}

const clockWindow: RecordingSpan = { startedAt: at(0), endedAt: at(60) };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRecordingMarkers", () => {
  test("labels a commit with its short sha and summary", () => {
    expect(
      buildRecordingMarkers({
        commits: [
          { sha: "a1b2c3d4e5f6", summary: "Add parser", committedAt: at(10) },
        ],
        prompts: [],
        clockWindow,
      }),
    ).toEqual([
      {
        kind: RecordingMarkerKind.Commit,
        at: at(10),
        label: "Commit a1b2c3d · Add parser",
      },
    ]);
  });

  test("labels a prompt with its clipped text", () => {
    const text = "x".repeat(ACTIVITY_SNIPPET_MAX_CHARS + 10);
    const [marker] = buildRecordingMarkers({
      commits: [],
      prompts: [{ occurredAt: at(5), text }],
      clockWindow,
    });
    expect(marker?.kind).toBe(RecordingMarkerKind.Prompt);
    expect(marker?.label).toBe(
      `Prompt · ${"x".repeat(ACTIVITY_SNIPPET_MAX_CHARS)}…`,
    );
  });

  test("drops markers outside the clock window and keeps its edges", () => {
    const markers = buildRecordingMarkers({
      commits: [
        { sha: "before0", summary: "early", committedAt: at(-1) },
        { sha: "start00", summary: "start", committedAt: at(0) },
        { sha: "end0000", summary: "end", committedAt: at(60) },
        { sha: "after00", summary: "late", committedAt: at(61) },
      ],
      prompts: [],
      clockWindow,
    });
    expect(markers.map((marker) => marker.at)).toEqual([at(0), at(60)]);
  });

  test("orders commits and prompts together by time", () => {
    const markers = buildRecordingMarkers({
      commits: [
        { sha: "c2", summary: "second", committedAt: at(30) },
        { sha: "c1", summary: "first", committedAt: at(10) },
      ],
      prompts: [{ occurredAt: at(20), text: "fix the test" }],
      clockWindow,
    });
    expect(markers.map((marker) => marker.kind)).toEqual([
      RecordingMarkerKind.Commit,
      RecordingMarkerKind.Prompt,
      RecordingMarkerKind.Commit,
    ]);
  });
});
