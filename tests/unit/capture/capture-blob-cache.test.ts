import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  CAPTURE_BLOB_CACHE_PREFIX,
  CAPTURE_BLOB_CACHE_TTL_SECONDS,
} from "@/lib/constants/capture";
import { readCaptureBlobs } from "@/server/cache/capture-blob-cache";

const { mgetMock, setMock, downloadObjectMock } = vi.hoisted(() => ({
  mgetMock: vi.fn(),
  setMock: vi.fn(),
  downloadObjectMock: vi.fn(),
}));

vi.mock("@/server/redis", () => ({
  redis: { mget: mgetMock, set: setMock },
}));

vi.mock("@/server/storage", () => ({
  downloadObject: downloadObjectMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CACHED_EVENT = { id: "event-cached", blobKey: "capture/scope/a.json" };
const MISSED_EVENT = { id: "event-missed", blobKey: "capture/scope/b.json" };
const BLOBLESS_EVENT = { id: "event-blobless", blobKey: null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBytes(body: string): Uint8Array {
  return new TextEncoder().encode(body);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCaptureBlobs", () => {
  beforeEach(() => {
    mgetMock.mockReset().mockResolvedValue(["cached body", null]);
    setMock.mockReset().mockResolvedValue("OK");
    downloadObjectMock.mockReset().mockResolvedValue(toBytes("fresh body"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a cached body skips storage and a missed one is downloaded and cached", async () => {
    const blobs = await readCaptureBlobs({
      events: [CACHED_EVENT, BLOBLESS_EVENT, MISSED_EVENT],
    });

    expect(blobs).toEqual({
      [CACHED_EVENT.id]: "cached body",
      [MISSED_EVENT.id]: "fresh body",
    });
    expect(mgetMock).toHaveBeenCalledWith([
      `${CAPTURE_BLOB_CACHE_PREFIX}:${CACHED_EVENT.blobKey}`,
      `${CAPTURE_BLOB_CACHE_PREFIX}:${MISSED_EVENT.blobKey}`,
    ]);
    expect(downloadObjectMock).toHaveBeenCalledOnce();
    expect(downloadObjectMock).toHaveBeenCalledWith(MISSED_EVENT.blobKey);
    expect(setMock).toHaveBeenCalledWith(
      `${CAPTURE_BLOB_CACHE_PREFIX}:${MISSED_EVENT.blobKey}`,
      "fresh body",
      "EX",
      CAPTURE_BLOB_CACHE_TTL_SECONDS,
    );
  });

  test("a Redis outage downloads every body", async () => {
    mgetMock.mockRejectedValue(new Error("redis unreachable"));
    setMock.mockRejectedValue(new Error("redis unreachable"));

    const blobs = await readCaptureBlobs({
      events: [CACHED_EVENT, MISSED_EVENT],
    });

    expect(blobs).toEqual({
      [CACHED_EVENT.id]: "fresh body",
      [MISSED_EVENT.id]: "fresh body",
    });
    expect(downloadObjectMock).toHaveBeenCalledTimes(2);
  });

  test("an unreadable blob is left out and not cached", async () => {
    downloadObjectMock.mockRejectedValue(new Error("object not found"));

    const blobs = await readCaptureBlobs({
      events: [CACHED_EVENT, MISSED_EVENT],
    });

    expect(blobs).toEqual({ [CACHED_EVENT.id]: "cached body" });
    expect(setMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledOnce();
  });

  test("events without blobs never reach Redis", async () => {
    expect(await readCaptureBlobs({ events: [BLOBLESS_EVENT] })).toEqual({});
    expect(mgetMock).not.toHaveBeenCalled();
    expect(downloadObjectMock).not.toHaveBeenCalled();
  });
});
