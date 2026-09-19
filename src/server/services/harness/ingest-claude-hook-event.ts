import { and, count, eq, gte, max } from "drizzle-orm";
import { WORKBENCH_TELEMETRY_MAX_DURATION_MS } from "@/lib/constants/workbench";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import {
  AgentProviderKind,
  AgentSessionStatus,
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { HarnessStopMetrics } from "@/lib/types/harness";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentSessionEvent,
} from "@/server/db/schema";
import type { AssessmentAgentSession } from "@/server/db/types";
import { ensureHarnessAgentSession } from "@/server/services/harness/ensure-harness-agent-session";
import { recordAgentTranscript } from "@/server/services/workbench/record-agent-transcript";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { recordWorkbenchPrompts } from "@/server/services/workbench/record-workbench-prompts";
import { sendWorkbenchMetricsRollup } from "@/server/services/workbench/send-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestClaudeHookEventInput = {
  assessmentId: string;
  event: ClaudeHookEvent;
  receivedAt: Date;
  /** Which coding agent sent the hook, resolved from the request User-Agent. */
  provider: AgentProviderKind;
};

type ComputeStopMetricsInput = {
  event: ClaudeHookEvent;
  session: AssessmentAgentSession;
  assessmentId: string;
  receivedAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOTHING_INGESTED: SessionEventIngestResult = {
  acceptedCount: 0,
  duplicateCount: 0,
  rejectedCount: 1,
};

const STOP_HOOK_EVENTS = [
  ClaudeHookEventName.Stop,
  ClaudeHookEventName.StopFailure,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A hook carries no turn timing, so a Stop's duration is the wall time since its
// prompt row landed and its tool count is the tool events since then; without a
// prompt_id to find that row, both are zero.
async function computeStopMetrics({
  event,
  session,
  assessmentId,
  receivedAt,
  database,
}: ComputeStopMetricsInput): Promise<HarnessStopMetrics> {
  const zero: HarnessStopMetrics = { durationMs: 0, toolUseCount: 0 };
  if (!STOP_HOOK_EVENTS.includes(event.hook_event_name) || !event.prompt_id) {
    return zero;
  }

  const promptClientEventId = await toHarnessClientEventId({
    sessionId: event.session_id,
    hookEventName: ClaudeHookEventName.UserPromptSubmit,
    discriminator: event.prompt_id,
  });
  const [promptRow] = await database
    .select({ occurredAt: assessmentSessionEvent.occurredAt })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(assessmentSessionEvent.clientEventId, promptClientEventId),
      ),
    )
    .limit(1);
  if (!promptRow) return zero;

  const durationMs = Math.min(
    Math.max(receivedAt.getTime() - promptRow.occurredAt.getTime(), 0),
    WORKBENCH_TELEMETRY_MAX_DURATION_MS,
  );
  const [toolCount] = await database
    .select({ value: count() })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(assessmentSessionEvent.agentSessionId, session.id),
        eq(assessmentSessionEvent.kind, AssessmentSessionEventKind.AgentToolUsed),
        gte(assessmentSessionEvent.occurredAt, promptRow.occurredAt),
      ),
    );

  return { durationMs, toolUseCount: toolCount?.value ?? 0 };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction so a hook's event and its transcript rows land together, and
// the transcript is gated on the event actually inserting: a redelivered hook
// inserts no event and so writes no duplicate transcript rows. The rollup fires
// after commit and unawaited, since a per-tool-call hook must not wait on Inngest.
/** Persist one authenticated Claude Code hook into an assessment's telemetry. */
export async function ingestClaudeHookEvent({
  assessmentId,
  event,
  receivedAt,
  provider,
}: IngestClaudeHookEventInput): Promise<SessionEventIngestResult> {
  const result = await db.transaction(async (tx) => {
    const session = await ensureHarnessAgentSession({
      assessmentId,
      session: {
        providerSessionId: event.session_id,
        provider,
        worktreePath: event.cwd,
      },
      database: tx,
    });
    if (!session) return NOTHING_INGESTED;

    const stopMetrics = await computeStopMetrics({
      event,
      session,
      assessmentId,
      receivedAt,
      database: tx,
    });
    const mapped = await mapClaudeHookEvent({
      event,
      receivedAt,
      agentSessionId: session.id,
      worktreeId: session.worktreeId,
      sessionTurnCount: session.turnCount,
      stopMetrics,
      provider,
    });

    const ingest = await recordSessionEvents({
      emitter: { source: SessionEventSource.Harness, assessmentId },
      events: mapped.sessionEvents,
      sentAt: receivedAt,
      receivedAt,
      preRejectedCount: 0,
      database: tx,
    });

    if (ingest.acceptedCount > 0 && mapped.transcriptEntries.length > 0) {
      const [maxRow] = await tx
        .select({ value: max(assessmentAgentMessage.ordinal) })
        .from(assessmentAgentMessage)
        .where(eq(assessmentAgentMessage.agentSessionId, session.id));
      const base = (maxRow?.value ?? -1) + 1;
      await recordAgentTranscript({
        sandboxAssessmentId: assessmentId,
        entries: mapped.transcriptEntries.map((entry) => ({
          ...entry,
          ordinal: base + entry.ordinal,
        })),
        database: tx,
      });
    }

    // Closed is terminal; the guard keeps the first closedAt so a redelivered
    // SessionEnd never restamps it.
    if (
      ingest.acceptedCount > 0 &&
      mapped.closesSession &&
      toAgentSessionStatus(session.status) !== AgentSessionStatus.Closed
    ) {
      await tx
        .update(assessmentAgentSession)
        .set({ status: AgentSessionStatus.Closed, closedAt: receivedAt })
        .where(eq(assessmentAgentSession.id, session.id));
    }

    await recordWorkbenchPrompts({ assessmentId, database: tx });
    return ingest;
  });

  if (result.acceptedCount > 0) {
    void sendWorkbenchMetricsRollup({ assessmentId, receivedAt });
  }
  return result;
}
