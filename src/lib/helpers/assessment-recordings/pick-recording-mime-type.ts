import type { PickRecordingMimeTypeInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// `isTypeSupported` is passed in rather than read off MediaRecorder, so the
// preference order can be tested without a browser.
/** The first candidate mime type the browser can record, or null when it can record none. */
export function pickRecordingMimeType({
  candidates,
  isTypeSupported,
}: PickRecordingMimeTypeInput): string | null {
  return candidates.find((candidate) => isTypeSupported(candidate)) ?? null;
}
