import { CAPTURE_QUERY_UNAVAILABLE_SENTENCES } from "@/lib/constants/capture";
import {
  CaptureQueryResultKind,
  type CaptureQueryUnavailableReason,
} from "@/lib/enums/capture-query";
import type { CaptureQueryUnavailable } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A capture query's no-answer for a reason, with the sentence the reader relays. */
export function toCaptureQueryUnavailable(
  reason: CaptureQueryUnavailableReason,
): CaptureQueryUnavailable {
  return {
    kind: CaptureQueryResultKind.Unavailable,
    reason,
    sentence: CAPTURE_QUERY_UNAVAILABLE_SENTENCES[reason],
  };
}
