import { and, eq, ne } from "drizzle-orm";
import { AssessmentEvalMilestone } from "@/lib/enums/assessment-evals";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type { SessionRecordPartCounts } from "@/lib/types/session-record";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotation, sessionRecord } from "@/server/db/schema";
import { loadSessionRecordInputs } from "@/server/services/session-record/load-session-record-inputs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSessionRecordInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The metrics read the record as revived, so they match what any reader will
// see. A build that finds the row already ready lost a race and writes nothing.
/** Freeze a claimed session record and its rule metrics, once. */
export async function buildSessionRecord({
  sessionRecordId,
  database = db,
}: BuildSessionRecordInput): Promise<void> {
  const inputs = await loadSessionRecordInputs({ sessionRecordId, database });
  const stored = await freezeSessionRecord(inputs);
  const record = toSessionRecord(stored);
  const annotations = await computeCaptureFeatures({
    scopeId: record.meta.scopeId,
    sessionRecordId,
    rows: record,
    // From the clock's start, as live projection measures it, not from accept.
    scopeSpan: {
      startedAt:
        record.meta.milestones.find(
          ({ milestone }) => milestone === AssessmentEvalMilestone.Started,
        )?.at ?? record.meta.startedAt,
      endedAt: record.meta.endedAt,
    },
    capabilities: [
      ...new Set(
        record.sources.streams.flatMap(({ capabilities }) => capabilities),
      ),
    ],
  });
  const partCounts: SessionRecordPartCounts = {
    sessions: stored.sessions.length,
    turns: stored.turns.length,
    spans: stored.spans.length,
    codeChanges: stored.codeChanges.length,
    commits: stored.commits.length,
    mediaCoverage: stored.mediaCoverage.length,
    humanActions: stored.humanActions.length,
  };

  // An ingest that began before the close but committed after the last
  // projection is frozen as it stood; the build never waits on it.
  const laggingStreams = inputs.streams.filter(
    ({ eventCount, projectedEventCount }) => projectedEventCount < eventCount,
  );
  if (laggingStreams.length > 0) {
    console.warn(
      `[session-record] ${sessionRecordId} froze ${laggingStreams.length} stream(s) behind their events: ${laggingStreams.map(({ id }) => id).join(", ")}`,
    );
  }

  await database.transaction(async (transaction) => {
    const [built] = await transaction
      .update(sessionRecord)
      .set({
        status: SessionRecordStatus.Ready,
        record: stored,
        partCounts,
        byteSize: new TextEncoder().encode(JSON.stringify(stored)).byteLength,
        builtAt: new Date(),
      })
      .where(
        and(
          eq(sessionRecord.id, sessionRecordId),
          ne(sessionRecord.status, SessionRecordStatus.Ready),
        ),
      )
      .returning({ id: sessionRecord.id });
    if (!built || annotations.length === 0) return;
    await transaction
      .insert(captureAnnotation)
      .values(annotations)
      .onConflictDoNothing();
  });
}
