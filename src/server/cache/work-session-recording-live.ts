import {
  WORK_SESSION_RECORDING_LIVE_PREFIX,
  WORK_SESSION_RECORDING_LIVE_READ_TIMEOUT_MS,
  WORK_SESSION_RECORDING_LIVE_TTL_SECONDS,
} from "@/lib/constants/assessment-recordings";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Redis key one assessment's live-recording flag lives under. */
function toLiveKey(assessmentId: string): string {
  return `${WORK_SESSION_RECORDING_LIVE_PREFIX}:${assessmentId}`;
}

// /////////////////////////////////////////////
/* Cache */
// /////////////////////////////////////////////

// The flag only gates prompts, never the recording: a failed write is logged and
// swallowed so a segment upload never fails over it.
/** Mark an assessment's work session as recording, or refresh the mark. */
export async function markWorkSessionRecordingLive(
  assessmentId: string,
): Promise<void> {
  try {
    await redis.set(
      toLiveKey(assessmentId),
      "1",
      "EX",
      WORK_SESSION_RECORDING_LIVE_TTL_SECONDS,
    );
  } catch (error) {
    console.error(
      `[recording-live] Could not mark ${assessmentId} live:`,
      error,
    );
  }
}

/** Mark an assessment's work session as no longer recording. */
export async function clearWorkSessionRecordingLive(
  assessmentId: string,
): Promise<void> {
  try {
    await redis.del(toLiveKey(assessmentId));
  } catch (error) {
    console.error(
      `[recording-live] Could not clear ${assessmentId}:`,
      error,
    );
  }
}

// Fails open: an unreachable or slow Redis reads as recording, so an outage of
// ours never stops a candidate mid-assessment.
/** Whether an assessment's work session is recording now, as far as Redis can say in time. */
export async function isWorkSessionRecordingLive(
  assessmentId: string,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<boolean>((resolve) => {
    timer = setTimeout(
      () => resolve(true),
      WORK_SESSION_RECORDING_LIVE_READ_TIMEOUT_MS,
    );
  });
  const read = redis
    .exists(toLiveKey(assessmentId))
    .then((count) => count > 0)
    .catch(() => true);
  try {
    return await Promise.race([read, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}
