import { and, asc, eq, getTableColumns, inArray } from "drizzle-orm";
import { CAPTURE_BODY_LOAD_BATCH_SIZE } from "@/lib/constants/capture";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { toCaptureCapability } from "@/lib/helpers/capture/to-capture-capability";
import { toCaptureEventKind } from "@/lib/helpers/capture/to-capture-event-kind";
import { toCaptureSource } from "@/lib/helpers/capture/to-capture-source";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import type {
  CaptureBodyContents,
  CaptureFileContents,
  LoadedScopeProjection,
  ProjectedCaptureEvent,
  ProjectedCaptureStream,
  ProjectedRecording,
  ProjectedRepositoryCommit,
  StoredScopeProjection,
} from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agentSession,
  agentSpan,
  agentTurn,
  assessmentCommit,
  assessmentFollowUp,
  assessmentRepository,
  captureAnnotation,
  captureBody,
  captureCommit,
  captureEvent,
  captureFileVersion,
  captureScope,
  captureStream,
  codeChange,
  humanAction,
  mediaCoverage,
} from "@/server/db/schema";
import {
  findRecordingCoverageStamp,
  loadRecordingRows,
  toRecordingPlaybackTake,
} from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadScopeProjectionInputInput = {
  scopeId: string;
  database?: DbOrTransaction;
};

type ScopedLoadInput = {
  scopeId: string;
  database: DbOrTransaction;
};

type LoadScopeRecordingInput = {
  assessmentId: string;
  kind: AssessmentRecordingKind;
  database: DbOrTransaction;
};

type LoadEventBodiesInput = {
  scopeId: string;
  events: readonly ProjectedCaptureEvent[];
  database: DbOrTransaction;
};

type LoadRepositoryCommitsInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The annotation columns a projection compares; `created_at` is the database's own.
const { createdAt: _annotationCreatedAt, ...ANNOTATION_COLUMNS } =
  getTableColumns(captureAnnotation);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function loadCurrentRows({
  scopeId,
  database,
}: ScopedLoadInput): Promise<StoredScopeProjection> {
  const [
    sessions,
    turns,
    spans,
    codeChanges,
    commits,
    coverage,
    humanActions,
    annotations,
  ] = await Promise.all([
    database
      .select()
      .from(agentSession)
      .where(eq(agentSession.scopeId, scopeId)),
    database.select().from(agentTurn).where(eq(agentTurn.scopeId, scopeId)),
    database.select().from(agentSpan).where(eq(agentSpan.scopeId, scopeId)),
    database.select().from(codeChange).where(eq(codeChange.scopeId, scopeId)),
    database
      .select()
      .from(captureCommit)
      .where(eq(captureCommit.scopeId, scopeId)),
    database
      .select()
      .from(mediaCoverage)
      .where(eq(mediaCoverage.scopeId, scopeId)),
    database.select().from(humanAction).where(eq(humanAction.scopeId, scopeId)),
    database
      .select(ANNOTATION_COLUMNS)
      .from(captureAnnotation)
      .where(eq(captureAnnotation.scopeId, scopeId)),
  ]);
  return {
    sessions,
    turns,
    spans,
    codeChanges,
    commits,
    mediaCoverage: coverage,
    humanActions,
    annotations,
  };
}

// A follow-up has one take of its own kind on its attempt, so both kinds read
// their recording the same way the player does.
async function loadScopeRecording({
  assessmentId,
  kind,
  database,
}: LoadScopeRecordingInput): Promise<ProjectedRecording> {
  const [rows, stamp] = await Promise.all([
    loadRecordingRows({ assessmentId, kind, database }),
    findRecordingCoverageStamp({ assessmentId, kind, database }),
  ]);
  return {
    takes: rows.takes.map(toRecordingPlaybackTake),
    segments: rows.segments.map((segment) => ({
      recordingId: segment.recordingId,
      stream: toAssessmentRecordingStream(segment.stream),
      startedAt: segment.startedAt,
      endedAt: segment.endedAt,
    })),
    stampedGaps:
      stamp === null
        ? null
        : stamp.gaps.map((gap) => {
            const startedAt = new Date(gap.startedAt);
            const endedAt = new Date(gap.endedAt);
            return {
              startedAt,
              endedAt,
              durationMs: endedAt.getTime() - startedAt.getTime(),
              reason: gap.reason,
            };
          }),
  };
}

function loadRepositoryCommits({
  assessmentId,
  database,
}: LoadRepositoryCommitsInput): Promise<ProjectedRepositoryCommit[]> {
  return database
    .select({
      sha: assessmentCommit.sha,
      message: assessmentCommit.message,
      authoredAt: assessmentCommit.authoredAt,
      committedAt: assessmentCommit.committedAt,
      additions: assessmentCommit.additions,
      deletions: assessmentCommit.deletions,
      changedFileCount: assessmentCommit.changedFileCount,
      afterDeadline: assessmentCommit.afterDeadline,
      isCandidateAuthored: assessmentCommit.isCandidateAuthored,
      isBaseline: assessmentCommit.isBaseline,
      isMergeCommit: assessmentCommit.isMergeCommit,
    })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(eq(assessmentRepository.assessmentId, assessmentId));
}

async function loadScopeStreams({
  scopeId,
  database,
}: ScopedLoadInput): Promise<ProjectedCaptureStream[]> {
  const rows = await database
    .select({
      id: captureStream.id,
      source: captureStream.source,
      provider: captureStream.provider,
      sourceKey: captureStream.sourceKey,
      capabilities: captureStream.capabilities,
    })
    .from(captureStream)
    .where(eq(captureStream.scopeId, scopeId))
    .orderBy(asc(captureStream.id));
  return rows.flatMap((row): ProjectedCaptureStream[] => {
    const source = toCaptureSource(row.source);
    if (source === null) return [];
    return [
      {
        id: row.id,
        source,
        provider:
          row.provider === null ? null : toAgentProviderKind(row.provider),
        sourceKey: row.sourceKey,
        capabilities: row.capabilities.flatMap((capability) => {
          const known = toCaptureCapability(capability);
          return known === null ? [] : [known];
        }),
      },
    ];
  });
}

function loadScopeEvents({ scopeId, database }: ScopedLoadInput) {
  return database
    .select({
      id: captureEvent.id,
      streamId: captureEvent.streamId,
      seq: captureEvent.seq,
      kind: captureEvent.kind,
      payload: captureEvent.payload,
      bodyRefs: captureEvent.bodyRefs,
      occurredAt: captureEvent.occurredAt,
      ingestOrdinal: captureEvent.ingestOrdinal,
    })
    .from(captureEvent)
    .innerJoin(captureStream, eq(captureStream.id, captureEvent.streamId))
    .where(eq(captureStream.scopeId, scopeId))
    .orderBy(asc(captureEvent.occurredAt), asc(captureEvent.id));
}

// Only the bodies events name: a derived L1 body is the projector's output, not its input.
async function loadEventBodies({
  scopeId,
  events,
  database,
}: LoadEventBodiesInput): Promise<CaptureBodyContents> {
  const refs = [
    ...new Set(events.flatMap(({ bodyRefs }) => Object.values(bodyRefs))),
  ];
  const batches = await Promise.all(
    splitIntoBatches(refs, CAPTURE_BODY_LOAD_BATCH_SIZE).map((batch) =>
      database
        .select({ sha256: captureBody.sha256, content: captureBody.content })
        .from(captureBody)
        .where(
          and(
            eq(captureBody.scopeId, scopeId),
            inArray(captureBody.sha256, batch),
          ),
        ),
    ),
  );
  const bodies = new Map(
    batches.flat().map(({ sha256, content }) => [sha256, content]),
  );
  if (bodies.size !== refs.length) throw new CaptureBodyMissingError();
  return bodies;
}

// A binary version has no body, so its text reads as null.
async function loadFileContents({
  scopeId,
  database,
}: ScopedLoadInput): Promise<CaptureFileContents> {
  const rows = await database
    .select({ gitSha: captureFileVersion.gitSha, content: captureBody.content })
    .from(captureFileVersion)
    .leftJoin(
      captureBody,
      and(
        eq(captureBody.scopeId, captureFileVersion.scopeId),
        eq(captureBody.sha256, captureFileVersion.bodySha256),
      ),
    )
    .where(eq(captureFileVersion.scopeId, scopeId));
  return new Map(rows.map(({ gitSha, content }) => [gitSha, content]));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One repeatable-read snapshot, so the events, the rows they replace and the
// counts stamped as read all describe the same moment. Null when the scope is gone.
/** Read everything one projection of a capture scope needs, the bodies its events name included. */
export async function loadScopeProjectionInput({
  scopeId,
  database = db,
}: LoadScopeProjectionInputInput): Promise<LoadedScopeProjection | null> {
  return database.transaction(
    async (transaction) => {
      const [scope] = await transaction
        .select({
          assessmentId: captureScope.assessmentId,
          followUpId: captureScope.followUpId,
          startedAt: captureScope.startedAt,
          endedAt: captureScope.endedAt,
        })
        .from(captureScope)
        .where(eq(captureScope.id, scopeId))
        .limit(1);
      if (!scope) return null;

      const [followUp] =
        scope.followUpId === null
          ? []
          : await transaction
              .select({ assessmentId: assessmentFollowUp.assessmentId })
              .from(assessmentFollowUp)
              .where(eq(assessmentFollowUp.id, scope.followUpId))
              .limit(1);
      const assessmentId = followUp?.assessmentId ?? scope.assessmentId;
      if (assessmentId === null) return null;

      const kind =
        scope.followUpId === null
          ? CaptureScopeKind.Assessment
          : CaptureScopeKind.FollowUp;
      const scoped = { scopeId, database: transaction };
      const [streams, eventRows, fileContents, current, recording, commits] =
        await Promise.all([
          loadScopeStreams(scoped),
          loadScopeEvents(scoped),
          loadFileContents(scoped),
          loadCurrentRows(scoped),
          loadScopeRecording({
            assessmentId,
            kind:
              kind === CaptureScopeKind.Assessment
                ? AssessmentRecordingKind.WorkSession
                : AssessmentRecordingKind.FollowUp,
            database: transaction,
          }),
          // A follow-up pushes nothing; its sandbox is pinned to the submitted head.
          kind === CaptureScopeKind.Assessment
            ? loadRepositoryCommits({ assessmentId, database: transaction })
            : Promise.resolve([]),
        ]);

      const events = eventRows.flatMap(
        ({ ingestOrdinal: _ordinal, ...row }): ProjectedCaptureEvent[] => {
          const eventKind = toCaptureEventKind(row.kind);
          return eventKind === null ? [] : [{ ...row, kind: eventKind }];
        },
      );
      const bodies = await loadEventBodies({
        scopeId,
        events,
        database: transaction,
      });
      // The highest ordinal, not the row count: a count can't tell which rows
      // a concurrent append added, while ordinals only ever grow.
      const maxOrdinalByStreamId = eventRows.reduce(
        (ordinals, { streamId, ingestOrdinal }) =>
          ingestOrdinal > (ordinals.get(streamId) ?? 0)
            ? new Map([...ordinals, [streamId, ingestOrdinal]])
            : ordinals,
        new Map<string, number>(),
      );
      return {
        input: {
          scope: {
            id: scopeId,
            kind,
            startedAt: scope.startedAt,
            endedAt: scope.endedAt,
          },
          streams,
          events,
          bodies,
          fileContents,
          recording,
          commits,
        },
        current,
        streamWatermarks: streams.map(({ id }) => ({
          streamId: id,
          maxIngestOrdinal: maxOrdinalByStreamId.get(id) ?? 0,
        })),
        recordingSegmentCount: recording.segments.length,
        commitCount: commits.length,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
