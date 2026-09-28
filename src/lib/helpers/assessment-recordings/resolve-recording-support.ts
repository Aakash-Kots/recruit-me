import { RecordingSupport } from "@/lib/enums/assessment-recordings";
import type { ResolveRecordingSupportInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MOBILE_USER_AGENT_PATTERN = /Android|iPhone|iPad|iPod|Mobile/i;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// iPadOS asks for the desktop site with a Mac user agent, so a touch-capable
// "Macintosh" is read as the tablet it is.
/** Whether this browser can record an assessment, and if not, why. */
export function resolveRecordingSupport({
  hasDisplayMedia,
  hasUserMedia,
  hasIndexedDb,
  mimeType,
  userAgent,
  maxTouchPoints,
}: ResolveRecordingSupportInput): RecordingSupport {
  const isIpadAsMac = userAgent.includes("Macintosh") && maxTouchPoints > 1;
  if (MOBILE_USER_AGENT_PATTERN.test(userAgent) || isIpadAsMac) {
    return RecordingSupport.Mobile;
  }
  if (!hasDisplayMedia || !hasUserMedia || !hasIndexedDb || mimeType === null) {
    return RecordingSupport.UnsupportedBrowser;
  }
  return RecordingSupport.Supported;
}
