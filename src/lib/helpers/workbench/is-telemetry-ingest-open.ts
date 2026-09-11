import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { IsTelemetryIngestOpenInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The grace exists for the two most valuable flushes, which both land after
// Submit: the page's final beacon and the daemon's last batch before terminate.
/** Whether an assessment still accepts telemetry at the moment a batch arrived. */
export function isTelemetryIngestOpen({
  status,
  submittedAt,
  closedAt,
  receivedAt,
}: IsTelemetryIngestOpenInput): boolean {
  if (status === AssessmentStatus.InProgress) return true;

  const endedAtMs = Math.max(
    submittedAt?.getTime() ?? Number.NEGATIVE_INFINITY,
    closedAt?.getTime() ?? Number.NEGATIVE_INFINITY,
  );

  return receivedAt.getTime() <= endedAtMs + WORKBENCH_TELEMETRY_LATE_GRACE_MS;
}
