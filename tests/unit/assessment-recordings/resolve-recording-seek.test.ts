import { describe, expect, test } from "vitest";
import { resolveRecordingSeek } from "@/lib/helpers/assessment-recordings/resolve-recording-seek";

const START_MS = Date.UTC(2026, 8, 27, 12, 0, 0);

const spanAt = (startMinute: number, endMinute: number) => ({
  startedAt: new Date(START_MS + startMinute * 60_000),
  endedAt: new Date(START_MS + endMinute * 60_000),
});

const atMinute = (minute: number) => START_MS + minute * 60_000;

const segments = [spanAt(0, 1), spanAt(1, 2), spanAt(5, 6)];

describe("resolveRecordingSeek", () => {
  test("lands inside the segment that covers the instant", () => {
    expect(resolveRecordingSeek({ segments, atMs: atMinute(1.5) })).toEqual({
      segmentIndex: 1,
      offsetMs: 30_000,
    });
  });

  test("an instant on a seam plays from the start of the later segment", () => {
    expect(resolveRecordingSeek({ segments, atMs: atMinute(1) })).toEqual({
      segmentIndex: 1,
      offsetMs: 0,
    });
  });

  test("an instant in a gap skips to the next segment", () => {
    expect(resolveRecordingSeek({ segments, atMs: atMinute(3) })).toEqual({
      segmentIndex: 2,
      offsetMs: 0,
    });
  });

  test("an instant before the first segment plays it from its start", () => {
    expect(resolveRecordingSeek({ segments, atMs: atMinute(-2) })).toEqual({
      segmentIndex: 0,
      offsetMs: 0,
    });
  });

  test("an instant past the last segment has nothing to play", () => {
    expect(resolveRecordingSeek({ segments, atMs: atMinute(7) })).toBeNull();
  });

  test("no segments have nothing to play", () => {
    expect(
      resolveRecordingSeek({ segments: [], atMs: atMinute(0) }),
    ).toBeNull();
  });
});
