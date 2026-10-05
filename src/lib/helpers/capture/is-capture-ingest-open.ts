import { resolveCaptureIngestCloseAt } from "@/lib/helpers/capture/resolve-capture-ingest-close-at";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsCaptureIngestOpenInput = {
  /** Whether the subject is in progress right now. */
  isLive: boolean;
  /** When the scope ended, or null while it has not. */
  endedAt: Date | null;
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An accepted attempt has a scope but no live work yet, so a scope that has
// neither started work nor ended stays closed; the grace keeps hooks in flight at submit.
/** Whether a capture scope still accepts events received at this moment. */
export function isCaptureIngestOpen({
  isLive,
  endedAt,
  receivedAt,
}: IsCaptureIngestOpenInput): boolean {
  if (isLive) return true;
  if (endedAt === null) return false;
  return receivedAt <= resolveCaptureIngestCloseAt(endedAt);
}
