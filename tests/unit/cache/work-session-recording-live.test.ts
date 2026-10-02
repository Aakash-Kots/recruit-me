import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  WORK_SESSION_RECORDING_LIVE_READ_TIMEOUT_MS,
  WORK_SESSION_RECORDING_LIVE_TTL_SECONDS,
} from "@/lib/constants/assessment-recordings";
import {
  clearWorkSessionRecordingLive,
  isWorkSessionRecordingLive,
  markWorkSessionRecordingLive,
} from "@/server/cache/work-session-recording-live";

const { setMock, delMock, existsMock } = vi.hoisted(() => ({
  setMock: vi.fn(),
  delMock: vi.fn(),
  existsMock: vi.fn(),
}));

vi.mock("@/server/redis", () => ({
  redis: { set: setMock, del: delMock, exists: existsMock },
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const LIVE_KEY = `recording-live:${ASSESSMENT_ID}`;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("work session recording live flag", () => {
  beforeEach(() => {
    setMock.mockReset().mockResolvedValue("OK");
    delMock.mockReset().mockResolvedValue(1);
    existsMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("marks the flag with an expiry", async () => {
    await markWorkSessionRecordingLive(ASSESSMENT_ID);

    expect(setMock).toHaveBeenCalledWith(
      LIVE_KEY,
      "1",
      "EX",
      WORK_SESSION_RECORDING_LIVE_TTL_SECONDS,
    );
  });

  test("swallows a failed mark", async () => {
    setMock.mockRejectedValue(new Error("redis unreachable"));

    await expect(
      markWorkSessionRecordingLive(ASSESSMENT_ID),
    ).resolves.toBeUndefined();
  });

  test("swallows a failed clear", async () => {
    delMock.mockRejectedValue(new Error("redis unreachable"));

    await expect(
      clearWorkSessionRecordingLive(ASSESSMENT_ID),
    ).resolves.toBeUndefined();
    expect(delMock).toHaveBeenCalledWith(LIVE_KEY);
  });

  test("reads live while the flag is set", async () => {
    existsMock.mockResolvedValue(1);

    await expect(isWorkSessionRecordingLive(ASSESSMENT_ID)).resolves.toBe(true);
  });

  test("reads not live once the flag is gone", async () => {
    existsMock.mockResolvedValue(0);

    await expect(isWorkSessionRecordingLive(ASSESSMENT_ID)).resolves.toBe(
      false,
    );
  });

  test("fails open when Redis errors", async () => {
    existsMock.mockRejectedValue(new Error("redis unreachable"));

    await expect(isWorkSessionRecordingLive(ASSESSMENT_ID)).resolves.toBe(true);
  });

  test("fails open when Redis is too slow to answer", async () => {
    vi.useFakeTimers();
    existsMock.mockReturnValue(new Promise(() => undefined));

    const live = isWorkSessionRecordingLive(ASSESSMENT_ID);
    await vi.advanceTimersByTimeAsync(WORK_SESSION_RECORDING_LIVE_READ_TIMEOUT_MS);

    await expect(live).resolves.toBe(true);
  });
});
