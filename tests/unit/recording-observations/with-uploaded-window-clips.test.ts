import { FileState } from "@google/genai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { GeminiFileProcessingError } from "@/lib/errors/ai";
import type { ObservableRecordingSegment } from "@/lib/types/recording-observations";

const { upload, get, remove, downloadObject } = vi.hoisted(() => ({
  upload: vi.fn(),
  get: vi.fn(),
  remove: vi.fn(),
  downloadObject: vi.fn(),
}));

vi.mock("@/server/ai/gemini", () => ({
  gemini: { files: { upload, get, delete: remove } },
}));
vi.mock("@/server/storage", () => ({ downloadObject }));

const { withUploadedWindowClips } = await import(
  "@/server/services/recording-observations/with-uploaded-window-clips"
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildSegment(
  id: string,
  overrides: Partial<ObservableRecordingSegment> = {},
): ObservableRecordingSegment {
  return {
    id,
    stream: AssessmentRecordingStream.Screen,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: `assessment-recordings/asm_1/take_1/screen/${id}.webm`,
    mimeType: "video/webm",
    startedAt: new Date("2026-09-28T14:00:00.000Z"),
    endedAt: new Date("2026-09-28T14:01:00.000Z"),
    ...overrides,
  };
}

function deletedNames(): string[] {
  return remove.mock.calls.map(([params]) => (params as { name: string }).name).sort();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("withUploadedWindowClips", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    downloadObject.mockResolvedValue(new Uint8Array([1, 2, 3]));
    upload.mockImplementation(({ config }: { config: { displayName: string } }) =>
      Promise.resolve({ name: `files/${config.displayName}` }),
    );
    get.mockImplementation(({ name }: { name: string }) =>
      Promise.resolve({ name, state: FileState.ACTIVE, uri: `uri:${name}` }),
    );
    remove.mockResolvedValue({});
  });

  test("hands active clips to the callback in order, then deletes every upload", async () => {
    const result = await withUploadedWindowClips(
      { segments: [buildSegment("seg_0"), buildSegment("seg_1")] },
      (clips) => Promise.resolve(clips.map((clip) => clip.fileUri)),
    );

    expect(result).toEqual(["uri:files/seg_0", "uri:files/seg_1"]);
    expect(deletedNames()).toEqual(["files/seg_0", "files/seg_1"]);
  });

  test("a clip that fails processing throws, skips the callback, and still cleans up every upload", async () => {
    get.mockImplementation(({ name }: { name: string }) =>
      Promise.resolve(
        name === "files/seg_1"
          ? { name, state: FileState.FAILED, error: { message: "bad codec" } }
          : { name, state: FileState.ACTIVE, uri: `uri:${name}` },
      ),
    );
    const observe = vi.fn();

    await expect(
      withUploadedWindowClips(
        { segments: [buildSegment("seg_0"), buildSegment("seg_1")] },
        observe,
      ),
    ).rejects.toBeInstanceOf(GeminiFileProcessingError);

    expect(observe).not.toHaveBeenCalled();
    expect(deletedNames()).toEqual(["files/seg_0", "files/seg_1"]);
  });

  test("a failing callback still deletes every upload", async () => {
    await expect(
      withUploadedWindowClips({ segments: [buildSegment("seg_0")] }, () =>
        Promise.reject(new Error("model down")),
      ),
    ).rejects.toThrow("model down");

    expect(deletedNames()).toEqual(["files/seg_0"]);
  });

  test("a failed delete is logged, never thrown over the answer", async () => {
    remove.mockRejectedValue(new Error("delete failed"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      withUploadedWindowClips({ segments: [buildSegment("seg_0")] }, () =>
        Promise.resolve("answer"),
      ),
    ).resolves.toBe("answer");

    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  test("camera footage and pending segments are refused before anything is uploaded", async () => {
    for (const segment of [
      buildSegment("cam_0", { stream: AssessmentRecordingStream.Camera }),
      buildSegment("seg_9", { status: AssessmentRecordingSegmentStatus.Pending }),
    ]) {
      await expect(
        withUploadedWindowClips({ segments: [segment] }, () => Promise.resolve(null)),
      ).rejects.toBeInstanceOf(GeminiFileProcessingError);
    }

    expect(upload).not.toHaveBeenCalled();
  });
});
