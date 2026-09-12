import { and, eq, inArray } from "drizzle-orm";
import {
  SESSION_EVENT_SOURCES_BY_KIND,
  WORKBENCH_TELEMETRY_MAX_PAYLOAD_CHARS,
} from "@/lib/constants/workbench";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { SessionEventSource } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { correctEventOccurredAt } from "@/lib/helpers/workbench/correct-event-occurred-at";
import { isTelemetryIngestOpen } from "@/lib/helpers/workbench/is-telemetry-ingest-open";
import type { SessionEventInput } from "@/lib/schemas";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentSessionEvent,
  assessmentWorktree,
} from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionEventEmitter =
  | { source: SessionEventSource.Browser; userId: string; assessmentId: string }
  | {
      source: SessionEventSource.Daemon;
      sandboxId: string;
      assessmentId: string;
    };

type RecordSessionEventsInput = {
  emitter: SessionEventEmitter;
  events: SessionEventInput[];
  /** The emitter's clock when it sent the batch, for skew correction. */
  sentAt: Date;
  receivedAt: Date;
  /** Events the edge already rejected at parse time, folded into the result. */
  preRejectedCount: number;
  database?: DbOrTransaction;
};

type FindEmitterAssessmentInput = {
  emitter: SessionEventEmitter;
  database: DbOrTransaction;
};

type FindKnownWorktreeIdsInput = {
  assessmentId: string;
  events: SessionEventInput[];
  database: DbOrTransaction;
};

type FindKnownAgentSessionIdsInput = {
  assessmentId: string;
  events: SessionEventInput[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// For the browser the candidate join is the authorization; the daemon's bearer
// token already tied its sandbox to this assessment.
async function findEmitterAssessment({
  emitter,
  database,
}: FindEmitterAssessmentInput): Promise<Assessment | null> {
  if (emitter.source === SessionEventSource.Browser) {
    return findAssessmentForCandidate({
      userId: emitter.userId,
      assessmentId: emitter.assessmentId,
      database,
    });
  }

  const [row] = await database
    .select()
    .from(assessment)
    .where(eq(assessment.id, emitter.assessmentId))
    .limit(1);

  return row ?? null;
}

// Deleted worktrees still count: their rows stay, and an event from just
// before the delete is as real as any other.
async function findKnownWorktreeIds({
  assessmentId,
  events,
  database,
}: FindKnownWorktreeIdsInput): Promise<Set<string>> {
  const worktreeIds = [
    ...new Set(
      events.flatMap((event) => (event.worktreeId ? [event.worktreeId] : [])),
    ),
  ];
  if (worktreeIds.length === 0) return new Set();

  const rows = await database
    .select({ id: assessmentWorktree.id })
    .from(assessmentWorktree)
    .where(
      and(
        eq(assessmentWorktree.assessmentId, assessmentId),
        inArray(assessmentWorktree.id, worktreeIds),
      ),
    );

  return new Set(rows.map((row) => row.id));
}

// A foreign agent session id is dropped rather than trusted, so an event can
// only reference a session that already belongs to this assessment.
async function findKnownAgentSessionIds({
  assessmentId,
  events,
  database,
}: FindKnownAgentSessionIdsInput): Promise<Set<string>> {
  const agentSessionIds = [
    ...new Set(
      events.flatMap((event) =>
        event.agentSessionId ? [event.agentSessionId] : [],
      ),
    ),
  ];
  if (agentSessionIds.length === 0) return new Set();

  const rows = await database
    .select({ id: assessmentAgentSession.id })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        inArray(assessmentAgentSession.id, agentSessionIds),
      ),
    );

  return new Set(rows.map((row) => row.id));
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
  database = db,
}: RecordSessionEventsInput): Promise<SessionEventIngestResult> {
  const row = await findEmitterAssessment({ emitter, database });
  if (
    !row ||
    toAssessmentEnvironment(row.environment) !== AssessmentEnvironment.Workbench
  ) {
    throw new AssessmentNotFoundError();
  }

  const isOpen = isTelemetryIngestOpen({
    status: toAssessmentStatus(row.status),
    submittedAt: row.submittedAt,
    closedAt: row.closedAt,
    receivedAt,
  });
  if (!isOpen) {
    return {
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: preRejectedCount + events.length,
    };
  }

  const [knownWorktreeIds, knownAgentSessionIds] = await Promise.all([
    findKnownWorktreeIds({ assessmentId: row.id, events, database }),
    findKnownAgentSessionIds({ assessmentId: row.id, events, database }),
  ]);
  // An event referencing an agent session survives only when that session is
  // this assessment's; a foreign or unknown id is dropped, never inserted.
  const survivors = events.filter(
    (event) =>
      SESSION_EVENT_SOURCES_BY_KIND[event.kind] === emitter.source &&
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

  // Only a workbench assessment reaches here, and one is always accepted first.
  const acceptedAt = row.acceptedAt ?? receivedAt;
  const inserted = await database
    .insert(assessmentSessionEvent)
    .values(
      survivors.map((event) => ({
        assessmentId: row.id,
        sandboxId:
          emitter.source === SessionEventSource.Daemon ? emitter.sandboxId : null,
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
