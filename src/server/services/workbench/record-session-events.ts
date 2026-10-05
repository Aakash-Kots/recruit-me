import { and, eq, inArray } from "drizzle-orm";
import {
  SESSION_EVENT_SOURCES_BY_KIND,
  WORKBENCH_TELEMETRY_MAX_PAYLOAD_CHARS,
} from "@/lib/constants/workbench";
import { SessionEventSource } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { correctEventOccurredAt } from "@/lib/helpers/capture/correct-event-occurred-at";
import { isTelemetryIngestOpen } from "@/lib/helpers/workbench/is-telemetry-ingest-open";
import type { SessionEventInput } from "@/lib/schemas";
import type {
  ResolvedEventRefs,
  SessionEventEmitter,
  SessionEventIngestResult,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentSessionEvent,
  assessmentWorktree,
} from "@/server/db/schema";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordSessionEventsInput = {
  emitter: SessionEventEmitter;
  events: SessionEventInput[];
  /** The emitter's clock when it sent the batch, for skew correction. */
  sentAt: Date;
  receivedAt: Date;
  /** Events the edge already rejected at parse time, folded into the result. */
  preRejectedCount: number;
  /** Ids the caller already proved belong to the assessment, so they skip the lookup. */
  resolvedRefs?: ResolvedEventRefs;
  database?: DbOrTransaction;
};

type FindOpenEmitterAssessmentInput = {
  emitter: SessionEventEmitter;
  receivedAt: Date;
  database: DbOrTransaction;
};

// What the insert needs from the assessment once its window is known to be open.
type OpenEmitterAssessment = {
  assessmentId: string;
  acceptedAt: Date | null;
};

type FindKnownWorktreeIdsInput = {
  assessmentId: string;
  events: SessionEventInput[];
  resolvedWorktreeIds: ReadonlySet<string>;
  database: DbOrTransaction;
};

type FindKnownAgentSessionIdsInput = {
  assessmentId: string;
  events: SessionEventInput[];
  resolvedAgentSessionIds: ReadonlySet<string>;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_RESOLVED_REFS: ResolvedEventRefs = {
  agentSessionIds: new Set(),
  worktreeIds: new Set(),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// For the browser the candidate join is the authorization; the daemon's bearer
// token already tied its sandbox to this assessment. The harness's auth already
// loaded the row and checked it, so it costs no query. Null means the window closed.
async function findOpenEmitterAssessment({
  emitter,
  receivedAt,
  database,
}: FindOpenEmitterAssessmentInput): Promise<OpenEmitterAssessment | null> {
  if (emitter.source === SessionEventSource.Harness) {
    return {
      assessmentId: emitter.assessmentId,
      acceptedAt: emitter.acceptedAt,
    };
  }

  const row =
    emitter.source === SessionEventSource.Browser
      ? await findAssessmentForCandidate({
          userId: emitter.userId,
          assessmentId: emitter.assessmentId,
          database,
        })
      : (
          await database
            .select()
            .from(assessment)
            .where(eq(assessment.id, emitter.assessmentId))
            .limit(1)
        )[0];
  if (
    !row ||
    !isInstrumentedEnvironment(toAssessmentEnvironment(row.environment))
  ) {
    throw new AssessmentNotFoundError();
  }

  const isOpen = isTelemetryIngestOpen({
    status: toAssessmentStatus(row.status),
    submittedAt: row.submittedAt,
    closedAt: row.closedAt,
    receivedAt,
  });
  return isOpen ? { assessmentId: row.id, acceptedAt: row.acceptedAt } : null;
}

// Deleted worktrees still count: their rows stay, and an event from just
// before the delete is as real as any other.
async function findKnownWorktreeIds({
  assessmentId,
  events,
  resolvedWorktreeIds,
  database,
}: FindKnownWorktreeIdsInput): Promise<Set<string>> {
  const worktreeIds = [
    ...new Set(
      events.flatMap((event) => (event.worktreeId ? [event.worktreeId] : [])),
    ),
  ].filter((id) => !resolvedWorktreeIds.has(id));
  if (worktreeIds.length === 0) return new Set(resolvedWorktreeIds);

  const rows = await database
    .select({ id: assessmentWorktree.id })
    .from(assessmentWorktree)
    .where(
      and(
        eq(assessmentWorktree.assessmentId, assessmentId),
        inArray(assessmentWorktree.id, worktreeIds),
      ),
    );

  return new Set([...resolvedWorktreeIds, ...rows.map((row) => row.id)]);
}

// A foreign agent session id is dropped rather than trusted, so an event can
// only reference a session that already belongs to this assessment.
async function findKnownAgentSessionIds({
  assessmentId,
  events,
  resolvedAgentSessionIds,
  database,
}: FindKnownAgentSessionIdsInput): Promise<Set<string>> {
  const agentSessionIds = [
    ...new Set(
      events.flatMap((event) =>
        event.agentSessionId ? [event.agentSessionId] : [],
      ),
    ),
  ].filter((id) => !resolvedAgentSessionIds.has(id));
  if (agentSessionIds.length === 0) return new Set(resolvedAgentSessionIds);

  const rows = await database
    .select({ id: assessmentAgentSession.id })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        inArray(assessmentAgentSession.id, agentSessionIds),
      ),
    );

  return new Set([...resolvedAgentSessionIds, ...rows.map((row) => row.id)]);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A closed window answers with counts rather than an error, so an emitter
// stops resending instead of looping on a 4xx it can never fix.
/** Store one emitter's batch of session events, skipping replays and anything it may not claim. */
export async function recordSessionEvents({
  emitter,
  events,
  sentAt,
  receivedAt,
  preRejectedCount,
  resolvedRefs = NO_RESOLVED_REFS,
  database = db,
}: RecordSessionEventsInput): Promise<SessionEventIngestResult> {
  const open = await findOpenEmitterAssessment({
    emitter,
    receivedAt,
    database,
  });
  if (!open) {
    return {
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: preRejectedCount + events.length,
    };
  }

  const [knownWorktreeIds, knownAgentSessionIds] = await Promise.all([
    findKnownWorktreeIds({
      assessmentId: open.assessmentId,
      events,
      resolvedWorktreeIds: resolvedRefs.worktreeIds,
      database,
    }),
    findKnownAgentSessionIds({
      assessmentId: open.assessmentId,
      events,
      resolvedAgentSessionIds: resolvedRefs.agentSessionIds,
      database,
    }),
  ]);
  // An event referencing an agent session survives only when that session is
  // this assessment's; a foreign or unknown id is dropped, never inserted.
  const survivors = events.filter(
    (event) =>
      SESSION_EVENT_SOURCES_BY_KIND[event.kind].includes(emitter.source) &&
      JSON.stringify(event.payload).length <=
        WORKBENCH_TELEMETRY_MAX_PAYLOAD_CHARS &&
      (event.agentSessionId === null ||
        knownAgentSessionIds.has(event.agentSessionId)) &&
      (event.worktreeId === null || knownWorktreeIds.has(event.worktreeId)),
  );
  const rejectedCount = preRejectedCount + events.length - survivors.length;

  if (survivors.length === 0) {
    return { acceptedCount: 0, duplicateCount: 0, rejectedCount };
  }

  // Only an instrumented assessment reaches here, and one is always accepted first.
  const acceptedAt = open.acceptedAt ?? receivedAt;
  const inserted = await database
    .insert(assessmentSessionEvent)
    .values(
      survivors.map((event) => ({
        assessmentId: open.assessmentId,
        sandboxId:
          emitter.source === SessionEventSource.Daemon
            ? emitter.sandboxId
            : null,
        worktreeId: event.worktreeId,
        agentSessionId: event.agentSessionId,
        kind: event.kind,
        source: emitter.source,
        payload: event.payload,
        clientEventId: event.clientEventId,
        occurredAt: correctEventOccurredAt({
          occurredAt: new Date(event.occurredAt),
          sentAt,
          receivedAt,
          acceptedAt,
        }),
        receivedAt,
      })),
    )
    .onConflictDoNothing({
      target: [
        assessmentSessionEvent.assessmentId,
        assessmentSessionEvent.clientEventId,
      ],
    })
    .returning({ id: assessmentSessionEvent.id });

  return {
    acceptedCount: inserted.length,
    duplicateCount: survivors.length - inserted.length,
    rejectedCount,
  };
}
