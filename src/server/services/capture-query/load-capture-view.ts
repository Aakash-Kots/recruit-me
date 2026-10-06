import { and, eq, getTableColumns, inArray, isNull, or } from "drizzle-orm";
import { CaptureViewSourceKind } from "@/lib/enums/capture-query";
import type { CaptureView, CaptureViewSource } from "@/lib/types/capture-query";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotation } from "@/server/db/schema";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCaptureViewInput = CaptureViewSource & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const { createdAt: _annotationCreatedAt, ...ANNOTATION_COLUMNS } =
  getTableColumns(captureAnnotation);

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only the runs the caller names, so what a reader queried is what it stores.
/** Load a ready session record as a capture view, with its frozen metrics and the given runs' labels. */
export async function loadCaptureView({
  sessionRecordId,
  annotationRuns,
  database = db,
}: LoadCaptureViewInput): Promise<CaptureView> {
  const runIds = annotationRuns.map(({ id }) => id);
  const [{ scopeId, record }, annotations] = await Promise.all([
    loadSessionRecord({ sessionRecordId, database }),
    database
      .select(ANNOTATION_COLUMNS)
      .from(captureAnnotation)
      .where(
        and(
          eq(captureAnnotation.sessionRecordId, sessionRecordId),
          runIds.length === 0
            ? isNull(captureAnnotation.runId)
            : or(
                isNull(captureAnnotation.runId),
                inArray(captureAnnotation.runId, runIds),
              ),
        ),
      ),
  ]);
  const { meta, sources, recording: _recording, ...rows } = record;
  return {
    scopeId,
    meta,
    sources: sources.streams,
    rows,
    annotations,
    annotationRuns,
    origin: { kind: CaptureViewSourceKind.Record, sessionRecordId },
  };
}
