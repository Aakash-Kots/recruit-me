import { and, desc, eq } from "drizzle-orm";
import { CAPTURE_EAGER_ANNOTATION_KINDS } from "@/lib/constants/capture";
import {
  CaptureAnnotationRunStatus,
  CaptureScopeKind,
} from "@/lib/enums/capture";
import {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureViewSourceKind,
} from "@/lib/enums/capture-query";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import { toCaptureQueryUnavailable } from "@/lib/helpers/capture-query/to-capture-query-unavailable";
import type {
  CaptureQueryResult,
  CaptureView,
  CaptureViewAnnotationRun,
} from "@/lib/types/capture-query";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  captureAnnotationRun,
  captureScope,
  sessionRecord,
} from "@/server/db/schema";
import { loadCaptureView } from "@/server/services/capture-query/load-capture-view";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadLatestCaptureViewInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A record holds one run per kind per prompt version, so keeping the newest
// completed run of each kind in memory reads a handful of rows.
/** Load an attempt's newest ready session record as a capture view, with each model kind's newest completed run. */
export async function loadLatestCaptureView({
  assessmentId,
  database = dbRead,
}: LoadLatestCaptureViewInput): Promise<CaptureQueryResult<CaptureView>> {
  const [scope] = await database
    .select({ id: captureScope.id })
    .from(captureScope)
    .where(
      and(
        eq(captureScope.assessmentId, assessmentId),
        eq(captureScope.kind, CaptureScopeKind.Assessment),
      ),
    )
    .limit(1);
  if (!scope) {
    return toCaptureQueryUnavailable(
      CaptureQueryUnavailableReason.NoCaptureScope,
    );
  }

  const [record] = await database
    .select({ id: sessionRecord.id })
    .from(sessionRecord)
    .where(
      and(
        eq(sessionRecord.scopeId, scope.id),
        eq(sessionRecord.status, SessionRecordStatus.Ready),
      ),
    )
    .orderBy(desc(sessionRecord.builtAt))
    .limit(1);
  if (!record) {
    return toCaptureQueryUnavailable(
      CaptureQueryUnavailableReason.RecordNotReady,
    );
  }

  const runs = await database
    .select({ id: captureAnnotationRun.id, kind: captureAnnotationRun.kind })
    .from(captureAnnotationRun)
    .where(
      and(
        eq(captureAnnotationRun.sessionRecordId, record.id),
        eq(captureAnnotationRun.status, CaptureAnnotationRunStatus.Completed),
      ),
    )
    .orderBy(desc(captureAnnotationRun.completedAt));
  const annotationRuns = CAPTURE_EAGER_ANNOTATION_KINDS.flatMap(
    (kind): CaptureViewAnnotationRun[] => {
      const run = runs.find((candidate) => candidate.kind === kind);
      return run ? [{ id: run.id, kind }] : [];
    },
  );

  return {
    kind: CaptureQueryResultKind.Available,
    value: await loadCaptureView({
      kind: CaptureViewSourceKind.Record,
      sessionRecordId: record.id,
      annotationRuns,
      database,
    }),
  };
}
