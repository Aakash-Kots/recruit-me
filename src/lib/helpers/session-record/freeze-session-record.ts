import { toStreamInputDigest } from "@/lib/helpers/session-record/to-stream-input-digest";
import type { StoredCaptureRowSet } from "@/lib/types/capture";
import type {
  SessionRecordInputs,
  SessionRecordMeta,
  SessionRecordRecording,
  SessionRecordStreamSource,
  StoredJson,
  StoredSessionRecord,
} from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IdentifiedRow = {
  id: string;
};

type FrozenRowParts = Pick<StoredSessionRecord, keyof StoredCaptureRowSet>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A row with no start sorts last, so a record's order never depends on the
// order its load returned.
function sortByStart<Row extends IdentifiedRow>(
  rows: readonly Row[],
  toStartedAt: (row: Row) => Date | null,
): Row[] {
  const toStartMs = (row: Row) =>
    toStartedAt(row)?.getTime() ?? Number.POSITIVE_INFINITY;
  return rows.toSorted(
    (left, right) =>
      toStartMs(left) - toStartMs(right) || left.id.localeCompare(right.id),
  );
}

function freezeRows(rows: StoredCaptureRowSet): FrozenRowParts {
  return {
    sessions: sortByStart(rows.sessions, (row) => row.startedAt).map((row) => ({
      ...row,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
    })),
    turns: sortByStart(rows.turns, (row) => row.startedAt).map((row) => ({
      ...row,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
    })),
    spans: sortByStart(rows.spans, (row) => row.startedAt).map((row) => ({
      ...row,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
    })),
    // A change starts when it was proposed; one that landed unasked, when it did.
    codeChanges: sortByStart(
      rows.codeChanges,
      (row) => row.proposedAt ?? row.resolvedAt,
    ).map((row) => ({
      ...row,
      proposedAt: row.proposedAt?.toISOString() ?? null,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    })),
    commits: sortByStart(rows.commits, (row) => row.committedAt).map((row) => ({
      ...row,
      authoredAt: row.authoredAt.toISOString(),
      committedAt: row.committedAt.toISOString(),
    })),
    mediaCoverage: sortByStart(rows.mediaCoverage, (row) => row.startedAt).map(
      (row) => ({
        ...row,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt.toISOString(),
      }),
    ),
    humanActions: sortByStart(rows.humanActions, (row) => row.startedAt).map(
      (row) => ({
        ...row,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt?.toISOString() ?? null,
      }),
    ),
  };
}

function freezeMeta(meta: SessionRecordMeta): StoredJson<SessionRecordMeta> {
  return {
    ...meta,
    startedAt: meta.startedAt.toISOString(),
    endedAt: meta.endedAt.toISOString(),
    dueAt: meta.dueAt?.toISOString() ?? null,
    submittedAt: meta.submittedAt?.toISOString() ?? null,
    cutoffAt: meta.cutoffAt.toISOString(),
    milestones: meta.milestones.map(({ milestone, at }) => ({
      milestone,
      at: at.toISOString(),
    })),
  };
}

function freezeRecording(
  recording: SessionRecordRecording,
): StoredJson<SessionRecordRecording> {
  return {
    ...recording,
    takes: recording.takes.map((take) => ({
      ...take,
      startedAt: take.startedAt.toISOString(),
      endedAt: take.endedAt?.toISOString() ?? null,
    })),
  };
}

function toStreamSources({
  streams,
  events,
}: SessionRecordInputs): Promise<SessionRecordStreamSource[]> {
  return Promise.all(
    streams
      .toSorted((left, right) => left.id.localeCompare(right.id))
      .map(async ({ id, ...stream }) => ({
        streamId: id,
        ...stream,
        inputDigest: await toStreamInputDigest({
          events: events.filter(({ streamId }) => streamId === id),
          projectedEventCount: stream.projectedEventCount,
        }),
      })),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Stored as the JSON its column holds, so a build computes its frozen metrics
// from exactly what every reader will revive.
/** Freeze one scope's loaded L1 rows into the session record its jsonb column stores. */
export async function freezeSessionRecord(
  inputs: SessionRecordInputs,
): Promise<StoredSessionRecord> {
  return {
    ...freezeRows(inputs.rows),
    meta: freezeMeta(inputs.meta),
    sources: {
      streams: await toStreamSources(inputs),
      recordingSegments: inputs.recordingSegments,
      commits: inputs.commits,
    },
    recording: freezeRecording(inputs.recording),
  };
}
