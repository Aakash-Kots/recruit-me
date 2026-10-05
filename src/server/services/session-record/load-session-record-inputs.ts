import { and, asc, count, eq, lte, sql } from "drizzle-orm";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { CaptureEventKind } from "@/lib/enums/capture";
import {
  SessionRecordNotFoundError,
  SessionRecordScopeOpenError,
} from "@/lib/errors/session-record";
import { listAssessmentEvalMilestones } from "@/lib/helpers/assessment-evals/list-assessment-eval-milestones";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toCaptureCapability } from "@/lib/helpers/capture/to-capture-capability";
import { toCaptureSource } from "@/lib/helpers/capture/to-capture-source";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import type { SnapshotManifestFile } from "@/lib/schemas";
import type {
  SessionRecordDigestEvent,
  SessionRecordInputs,
  SessionRecordStreamRow,
} from "@/lib/types/session-record";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentCommit,
  assessmentRepository,
  captureEvent,
  captureScope,
  captureStream,
  sessionRecord,
} from "@/server/db/schema";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import {
  loadRecordingRows,
  toRecordingPlaybackTake,
} from "@/server/services/assessment-recordings/helpers";
import { loadScopeL1Rows } from "@/server/services/capture/load-scope-l1-rows";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadSessionRecordInputsInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

type ScopedLoadInput = {
  scopeId: string;
  database: DbOrTransaction;
};

type AssessmentLoadInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A stream from a source this build no longer knows is left out, as the
// projector leaves it out.
async function loadStreams({
  scopeId,
  database,
}: ScopedLoadInput): Promise<SessionRecordStreamRow[]> {
  const rows = await database
    .select({
      id: captureStream.id,
      source: captureStream.source,
      provider: captureStream.provider,
      sourceKey: captureStream.sourceKey,
      capabilities: captureStream.capabilities,
      eventCount: captureStream.eventCount,
      projectedEventCount: captureStream.projectedEventCount,
    })
    .from(captureStream)
    .where(eq(captureStream.scopeId, scopeId));
  return rows.flatMap((row): SessionRecordStreamRow[] => {
    const source = toCaptureSource(row.source);
    if (source === null) return [];
    return [
      {
        ...row,
        source,
        provider:
          row.provider === null ? null : toAgentProviderKind(row.provider),
        capabilities: row.capabilities.flatMap((capability) => {
          const known = toCaptureCapability(capability);
          return known === null ? [] : [known];
        }),
      },
    ];
  });
}

// Ids and hashes only: a snapshot's manifest is read out of its payload in
// Postgres, so no payload text crosses the wire.
async function loadDigestEvents({
  scopeId,
  database,
}: ScopedLoadInput): Promise<SessionRecordDigestEvent[]> {
  const rows = await database
    .select({
      id: captureEvent.id,
      streamId: captureEvent.streamId,
      ingestOrdinal: captureEvent.ingestOrdinal,
      bodyRefs: captureEvent.bodyRefs,
      files: sql<
        SnapshotManifestFile[] | null
      >`case when ${captureEvent.kind} = ${CaptureEventKind.SnapshotWindow} then ${captureEvent.payload}->'files' end`,
    })
    .from(captureEvent)
    .innerJoin(captureStream, eq(captureStream.id, captureEvent.streamId))
    .where(
      and(
        eq(captureStream.scopeId, scopeId),
        lte(captureEvent.ingestOrdinal, captureStream.projectedEventCount),
      ),
    )
    .orderBy(asc(captureEvent.streamId), asc(captureEvent.ingestOrdinal));
  return rows.map((row) => ({ ...row, files: row.files ?? [] }));
}

async function countCommits({
  assessmentId,
  database,
}: AssessmentLoadInput): Promise<number> {
  const [row] = await database
    .select({ count: count() })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(eq(assessmentRepository.assessmentId, assessmentId));
  return row?.count ?? 0;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One repeatable-read snapshot, so the rows, the watermarks they were stamped
// at and the events those watermarks name all describe the same moment.
/** Read everything one session record freezes. */
export async function loadSessionRecordInputs({
  sessionRecordId,
  database = db,
}: LoadSessionRecordInputsInput): Promise<SessionRecordInputs> {
  return database.transaction(
    async (transaction) => {
      const [row] = await transaction
        .select({
          headSha: sessionRecord.headSha,
          recordVersion: sessionRecord.version,
          projectorVersion: sessionRecord.projectorVersion,
          cutoffAt: sessionRecord.cutoffAt,
          scopeId: captureScope.id,
          scopeStartedAt: captureScope.startedAt,
          scopeEndedAt: captureScope.endedAt,
          disclosureVersion: captureScope.disclosureVersion,
          projectedRecordingSegmentCount:
            captureScope.projectedRecordingSegmentCount,
          projectedCommitCount: captureScope.projectedCommitCount,
          assessmentId: assessment.id,
          kind: assessment.kind,
          environment: assessment.environment,
          format: assessment.format,
          screenRecordingRequired: assessment.screenRecordingRequired,
          invitedAt: assessment.invitedAt,
          acceptedAt: assessment.acceptedAt,
          startBy: assessment.startBy,
          startedAt: assessment.startedAt,
          dueAt: assessment.dueAt,
          submittedAt: assessment.submittedAt,
        })
        .from(sessionRecord)
        .innerJoin(captureScope, eq(captureScope.id, sessionRecord.scopeId))
        .innerJoin(assessment, eq(assessment.id, captureScope.assessmentId))
        .where(eq(sessionRecord.id, sessionRecordId))
        .limit(1);
      if (!row) throw new SessionRecordNotFoundError();
      if (row.scopeEndedAt === null) throw new SessionRecordScopeOpenError();

      const scoped = { scopeId: row.scopeId, database: transaction };
      const forAssessment = {
        assessmentId: row.assessmentId,
        database: transaction,
      };
      const [streams, events, rows, recordingRows, stamp, liveCommitCount] =
        await Promise.all([
          loadStreams(scoped),
          loadDigestEvents(scoped),
          loadScopeL1Rows(scoped),
          loadRecordingRows({
            ...forAssessment,
            kind: AssessmentRecordingKind.WorkSession,
          }),
          readRecordingEvalStamp(forAssessment),
          countCommits(forAssessment),
        ]);

      return {
        meta: {
          scopeId: row.scopeId,
          assessmentId: row.assessmentId,
          headSha: row.headSha,
          ...toAssessmentKindFields(row),
          format: toAssessmentFormat(row.format),
          startedAt: row.scopeStartedAt,
          endedAt: row.scopeEndedAt,
          dueAt: row.dueAt,
          submittedAt: row.submittedAt,
          cutoffAt: row.cutoffAt,
          disclosureVersion: row.disclosureVersion,
          recordVersion: row.recordVersion,
          projectorVersion: row.projectorVersion,
          milestones: listAssessmentEvalMilestones(row),
        },
        streams,
        events,
        rows,
        recordingSegments: {
          projected: row.projectedRecordingSegmentCount,
          live: recordingRows.segments.length,
        },
        commits: {
          projected: row.projectedCommitCount,
          live: liveCommitCount,
        },
        recording: {
          required: row.screenRecordingRequired,
          stamp,
          takes: recordingRows.takes.map(toRecordingPlaybackTake),
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
