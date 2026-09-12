import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import {
  AgentSessionStatus,
  AgentTranscriptEntryKind,
  AgentTurnOutcome,
} from "@/lib/enums/workbench";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { AgentTranscriptEntry, AgentTranscriptEntryInput } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// sandboxAssessmentId names the assessment the daemon's bearer token already
// proved, so a transcript row can only ever land on that assessment's sessions.
type RecordAgentTranscriptInput = {
  sandboxAssessmentId: string;
  entries: AgentTranscriptEntryInput[];
  database?: DbOrTransaction;
};

type SessionRollup = {
  turnDelta: number;
  inputTokensDelta: number;
  outputTokensDelta: number;
  costDelta: number;
  lastMessageAt: Date;
  /** The newest inserted turn_result's provider session id, when it set one. */
  providerSessionId: string | null;
  /** The first user prompt among inserted rows, for a still-untitled session. */
  firstPromptText: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The highest-ordinal row tells the session where it is: a finished turn reads
// from its outcome, a recreate note interrupts, anything else is a live turn.
function deriveSessionStatus(entry: AgentTranscriptEntry): AgentSessionStatus {
  if (entry.kind === AgentTranscriptEntryKind.TurnResult) {
    switch (entry.outcome) {
      case AgentTurnOutcome.Completed:
        return AgentSessionStatus.Idle;
      case AgentTurnOutcome.Interrupted:
        return AgentSessionStatus.Interrupted;
      case AgentTurnOutcome.Failed:
        return AgentSessionStatus.Errored;
    }
  }
  if (entry.kind === AgentTranscriptEntryKind.SystemNote) {
    return AgentSessionStatus.Interrupted;
  }
  return AgentSessionStatus.Running;
}

// Every rollup is folded from the inserted rows alone, so replaying a batch that
// conflicts on every ordinal inserts nothing and moves no counter.
function foldSessionRollup(
  rows: { ordinal: number; occurredAt: Date; payload: AgentTranscriptEntry }[],
): SessionRollup {
  const ordered = [...rows].sort((a, b) => a.ordinal - b.ordinal);
  const rollup: SessionRollup = {
    turnDelta: 0,
    inputTokensDelta: 0,
    outputTokensDelta: 0,
    costDelta: 0,
    lastMessageAt: ordered[ordered.length - 1]?.occurredAt ?? new Date(0),
    providerSessionId: null,
    firstPromptText: null,
  };
  return ordered.reduce((acc, row) => {
    const entry = row.payload;
    if (
      entry.kind === AgentTranscriptEntryKind.UserPrompt &&
      acc.firstPromptText === null
    ) {
      return { ...acc, firstPromptText: entry.text };
    }
    if (entry.kind === AgentTranscriptEntryKind.TurnResult) {
      return {
        ...acc,
        turnDelta: acc.turnDelta + 1,
        inputTokensDelta: acc.inputTokensDelta + entry.inputTokens,
        outputTokensDelta: acc.outputTokensDelta + entry.outputTokens,
        costDelta: acc.costDelta + (entry.reportedCostNanoUsd ?? 0),
        providerSessionId: entry.providerSessionId ?? acc.providerSessionId,
      };
    }
    return acc;
  }, rollup);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Never throws on a foreign session id: the batch also carries this assessment's
// events, so one stray row must not fail the whole telemetry write.
/** Persist a daemon's transcript batch and fold its rollups onto each session. */
export async function recordAgentTranscript({
  sandboxAssessmentId,
  entries,
  database = db,
}: RecordAgentTranscriptInput): Promise<void> {
  if (entries.length === 0) return;

  const referencedIds = [...new Set(entries.map((entry) => entry.agentSessionId))];
  const sessionRows = await database
    .select({
      id: assessmentAgentSession.id,
      status: assessmentAgentSession.status,
      title: assessmentAgentSession.title,
    })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, sandboxAssessmentId),
        inArray(assessmentAgentSession.id, referencedIds),
      ),
    );
  const knownSessions = new Map(sessionRows.map((row) => [row.id, row]));

  const known = entries.filter((entry) => knownSessions.has(entry.agentSessionId));
  if (known.length === 0) return;

  const inserted = await database
    .insert(assessmentAgentMessage)
    .values(
      known.map((entry) => ({
        agentSessionId: entry.agentSessionId,
        ordinal: entry.ordinal,
        role: entry.role,
        payload: entry.entry,
        occurredAt: new Date(entry.occurredAt),
      })),
    )
    .onConflictDoNothing({
      target: [assessmentAgentMessage.agentSessionId, assessmentAgentMessage.ordinal],
    })
    .returning({
      agentSessionId: assessmentAgentMessage.agentSessionId,
      ordinal: assessmentAgentMessage.ordinal,
      occurredAt: assessmentAgentMessage.occurredAt,
      payload: assessmentAgentMessage.payload,
    });
  if (inserted.length === 0) return;

  const bySession = new Map<string, typeof inserted>();
  for (const row of inserted) {
    const rows = bySession.get(row.agentSessionId) ?? [];
    bySession.set(row.agentSessionId, [...rows, row]);
  }

  for (const [agentSessionId, rows] of bySession) {
    const session = knownSessions.get(agentSessionId);
    if (!session) continue;

    const rollup = foldSessionRollup(rows);
    const isClosed =
      toAgentSessionStatus(session.status) === AgentSessionStatus.Closed;

    // The whole table decides status, not just this batch, so an out-of-order
    // batch never regresses a session past a row with a higher ordinal.
    const [newest] = await database
      .select({ payload: assessmentAgentMessage.payload })
      .from(assessmentAgentMessage)
      .where(eq(assessmentAgentMessage.agentSessionId, agentSessionId))
      .orderBy(desc(assessmentAgentMessage.ordinal))
      .limit(1);

    await database
      .update(assessmentAgentSession)
      .set({
        turnCount: sql`${assessmentAgentSession.turnCount} + ${rollup.turnDelta}`,
        inputTokens: sql`${assessmentAgentSession.inputTokens} + ${rollup.inputTokensDelta}`,
        outputTokens: sql`${assessmentAgentSession.outputTokens} + ${rollup.outputTokensDelta}`,
        reportedCostNanoUsd: sql`${assessmentAgentSession.reportedCostNanoUsd} + ${rollup.costDelta}`,
        lastMessageAt: sql`GREATEST(${assessmentAgentSession.lastMessageAt}, ${rollup.lastMessageAt})`,
        ...(rollup.providerSessionId === null
          ? {}
          : { providerSessionId: rollup.providerSessionId }),
        ...(isClosed || !newest
          ? {}
          : { status: deriveSessionStatus(newest.payload) }),
        ...(isClosed ||
        rollup.firstPromptText === null ||
        session.title !== WORKBENCH_DEFAULT_SESSION_TITLE
          ? {}
          : { title: deriveSessionTitle(rollup.firstPromptText) }),
      })
      .where(eq(assessmentAgentSession.id, agentSessionId));
  }
}
