import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  AssessmentSessionEventKind,
  PromptScoreStatus,
} from "@/lib/enums/workbench";
import { computePromptGaps } from "@/lib/helpers/workbench/compute-prompt-gaps";
import type {
  PromptSubmittedPayload,
  RecordWorkbenchPromptsResult,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentPrompt, assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordWorkbenchPromptsInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

type PromptTimingEvent = {
  agentSessionId: string | null;
  /** True for prompt_submitted; the only other kind queried is agent_turn_completed. */
  isPrompt: boolean;
  occurredAt: Date;
};

type PromptTimingBySession = ReadonlyMap<
  string,
  { promptOccurredAts: Date[]; turnCompletedAts: Date[] }
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIMING_EVENT_KINDS = [
  AssessmentSessionEventKind.PromptSubmitted,
  AssessmentSessionEventKind.AgentTurnCompleted,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Group the two timing kinds by agent session so each prompt reads only its own. */
function groupTimingBySession(
  events: readonly PromptTimingEvent[],
): PromptTimingBySession {
  return events.reduce<
    Map<string, { promptOccurredAts: Date[]; turnCompletedAts: Date[] }>
  >((bySession, event) => {
    if (event.agentSessionId === null) return bySession;
    const existing = bySession.get(event.agentSessionId) ?? {
      promptOccurredAts: [],
      turnCompletedAts: [],
    };
    const next = event.isPrompt
      ? {
          ...existing,
          promptOccurredAts: [...existing.promptOccurredAts, event.occurredAt],
        }
      : {
          ...existing,
          turnCompletedAts: [...existing.turnCompletedAts, event.occurredAt],
        };
    return new Map(bySession).set(event.agentSessionId, next);
  }, new Map());
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent by construction: it selects prompt events that have no prompt row
// yet, and the unique index on session_event_id absorbs a concurrent batch. The
// prompt text is never copied — the event row remains the only holder of it.
/** Materialize a pending prompt row for every prompt event that has none. */
export async function recordWorkbenchPrompts({
  assessmentId,
  database = db,
}: RecordWorkbenchPromptsInput): Promise<RecordWorkbenchPromptsResult> {
  const unrecorded = await database
    .select({
      id: assessmentSessionEvent.id,
      agentSessionId: assessmentSessionEvent.agentSessionId,
      payload: assessmentSessionEvent.payload,
      occurredAt: assessmentSessionEvent.occurredAt,
    })
    .from(assessmentSessionEvent)
    .leftJoin(
      assessmentPrompt,
      eq(assessmentPrompt.sessionEventId, assessmentSessionEvent.id),
    )
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(
          assessmentSessionEvent.kind,
          AssessmentSessionEventKind.PromptSubmitted,
        ),
        // A prompt whose session was deleted has nothing to score against.
        isNotNull(assessmentSessionEvent.agentSessionId),
        isNull(assessmentPrompt.id),
      ),
    );

  if (unrecorded.length === 0) return { insertedPromptIds: [] };

  const sessionIds = [
    ...new Set(
      unrecorded.flatMap((event) =>
        event.agentSessionId === null ? [] : [event.agentSessionId],
      ),
    ),
  ];
  // The pgEnum column reads back as a plain string, so the kind is folded to a
  // boolean here rather than carried as the enum it will not assign to.
  const timingEvents = await database
    .select({
      agentSessionId: assessmentSessionEvent.agentSessionId,
      isPrompt: sql<boolean>`${assessmentSessionEvent.kind} = ${AssessmentSessionEventKind.PromptSubmitted}`,
      occurredAt: assessmentSessionEvent.occurredAt,
    })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        inArray(assessmentSessionEvent.agentSessionId, sessionIds),
        inArray(assessmentSessionEvent.kind, TIMING_EVENT_KINDS),
      ),
    );
  const timingBySession = groupTimingBySession(timingEvents);

  const rows = unrecorded.flatMap((event) => {
    if (event.agentSessionId === null) return [];
    // The kind filter above narrows the row; the column type cannot.
    const payload = event.payload as PromptSubmittedPayload;
    const timing = timingBySession.get(event.agentSessionId) ?? {
      promptOccurredAts: [],
      turnCompletedAts: [],
    };
    const gaps = computePromptGaps({
      promptOccurredAt: event.occurredAt,
      ...timing,
    });
    return [
      {
        assessmentId,
        agentSessionId: event.agentSessionId,
        sessionEventId: event.id,
        charCount: payload.charCount,
        wordCount: payload.wordCount,
        msSincePreviousPrompt: gaps.msSincePreviousPrompt,
        msSincePreviousTurnEnd: gaps.msSincePreviousTurnEnd,
        scoreStatus: PromptScoreStatus.Pending,
      },
    ];
  });

  const inserted = await database
    .insert(assessmentPrompt)
    .values(rows)
    .onConflictDoNothing({ target: assessmentPrompt.sessionEventId })
    .returning({ id: assessmentPrompt.id });

  return { insertedPromptIds: inserted.map((row) => row.id) };
}
