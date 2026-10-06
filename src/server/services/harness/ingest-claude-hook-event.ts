import { and, count, desc, eq, gte, max, sql } from "drizzle-orm";
import {
  HARNESS_CLAUDE_AGENT_TOOL_NAME,
  HARNESS_EVENT_LABEL_MAX_CHARS,
} from "@/lib/constants/harness";
import { WORKBENCH_TELEMETRY_MAX_DURATION_MS } from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import {
  AgentProviderKind,
  AgentSessionStatus,
  AssessmentSessionEventKind,
  ContextCompactionPhase,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { mapClaudeEditHook } from "@/lib/helpers/harness/map-claude-edit-hook";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { shouldIngestClaudeHookEvent } from "@/lib/helpers/harness/should-ingest-claude-hook-event";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import { toSubagentSessionPatch } from "@/lib/helpers/harness/to-subagent-session-patch";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { HarnessStopMetrics } from "@/lib/types/harness";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentSessionEvent,
} from "@/server/db/schema";
import type { AssessmentAgentSession } from "@/server/db/types";
import { ensureHarnessAgentSession } from "@/server/services/harness/ensure-harness-agent-session";
import {
  recordCodeEdit,
  rejectPendingCodeEdits,
} from "@/server/services/harness/record-code-edits";
import { recordAgentTranscript } from "@/server/services/workbench/record-agent-transcript";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { sendActivityMetricsRollup } from "@/server/services/workbench/send-activity-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestClaudeHookEventInput = {
  assessmentId: string;
  event: ClaudeHookEvent;
  receivedAt: Date;
  /** Which coding agent sent the hook, resolved from the request User-Agent. */
  provider: AgentProviderKind;
  /** The disclosure the candidate accepted, which bounds what is kept. */
  disclosureVersion: AssessmentDisclosureVersion;
  /** When the candidate accepted, as the harness auth already loaded it. */
  acceptedAt: Date | null;
};

type ComputeStopMetricsInput = {
  event: ClaudeHookEvent;
  session: AssessmentAgentSession;
  assessmentId: string;
  receivedAt: Date;
  database: DbOrTransaction;
};

type ComputeCompactionDurationInput = {
  event: ClaudeHookEvent;
  session: AssessmentAgentSession;
  receivedAt: Date;
  database: DbOrTransaction;
};

type UpdateSessionSettingsInput = {
  event: ClaudeHookEvent;
  session: AssessmentAgentSession;
  database: DbOrTransaction;
};

type PatchSubagentSessionInput = {
  event: ClaudeHookEvent;
  assessmentId: string;
  provider: AgentProviderKind;
  database: DbOrTransaction;
};

type SessionSettingsPatch = Partial<
  Pick<AssessmentAgentSession, "model" | "permissionMode" | "effortLevel">
>;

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

// Every way a session's turn ends; an edit still proposed by then was never applied.
const TURN_END_HOOK_EVENTS = [
  ...STOP_HOOK_EVENTS,
  ClaudeHookEventName.SubagentStop,
  ClaudeHookEventName.SessionEnd,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toClampedDurationMs(from: Date, to: Date): number {
  return Math.min(
    Math.max(to.getTime() - from.getTime(), 0),
    WORKBENCH_TELEMETRY_MAX_DURATION_MS,
  );
}

async function countToolEventsSince(
  session: AssessmentAgentSession,
  since: Date,
  database: DbOrTransaction,
): Promise<number> {
  const [toolCount] = await database
    .select({ value: count() })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, session.assessmentId),
        eq(assessmentSessionEvent.agentSessionId, session.id),
        eq(
          assessmentSessionEvent.kind,
          AssessmentSessionEventKind.AgentToolUsed,
        ),
        gte(assessmentSessionEvent.occurredAt, since),
      ),
    );
  return toolCount?.value ?? 0;
}

// A hook carries no turn timing, so a Stop's duration and tool count run from its
// prompt row; without a prompt_id to find that row, both are zero.
async function computeStopMetrics({
  event,
  session,
  assessmentId,
  receivedAt,
  database,
}: ComputeStopMetricsInput): Promise<HarnessStopMetrics> {
  const zero: HarnessStopMetrics = { durationMs: 0, toolUseCount: 0 };
  // A sub-agent has no prompt row; its one turn runs from its session's creation.
  if (event.hook_event_name === ClaudeHookEventName.SubagentStop) {
    return {
      durationMs: toClampedDurationMs(session.createdAt, receivedAt),
      toolUseCount: await countToolEventsSince(
        session,
        session.createdAt,
        database,
      ),
    };
  }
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

  return {
    durationMs: toClampedDurationMs(promptRow.occurredAt, receivedAt),
    toolUseCount: await countToolEventsSince(
      session,
      promptRow.occurredAt,
      database,
    ),
  };
}

// PreCompact and PostCompact share no key, so a compaction's duration runs from
// the session's latest started edge; null when that edge never landed.
async function computeCompactionDurationMs({
  event,
  session,
  receivedAt,
  database,
}: ComputeCompactionDurationInput): Promise<number | null> {
  if (event.hook_event_name !== ClaudeHookEventName.PostCompact) return null;
  const [startedRow] = await database
    .select({ occurredAt: assessmentSessionEvent.occurredAt })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, session.assessmentId),
        eq(assessmentSessionEvent.agentSessionId, session.id),
        eq(
          assessmentSessionEvent.kind,
          AssessmentSessionEventKind.ContextCompacted,
        ),
        sql`${assessmentSessionEvent.payload}->>'phase' = ${ContextCompactionPhase.Started}`,
      ),
    )
    .orderBy(desc(assessmentSessionEvent.occurredAt))
    .limit(1);
  return startedRow
    ? toClampedDurationMs(startedRow.occurredAt, receivedAt)
    : null;
}

// The session row carries the latest model, mode and effort so the picker can
// label it; written only on change, since nearly every hook repeats them.
async function updateSessionSettings({
  event,
  session,
  database,
}: UpdateSessionSettingsInput): Promise<void> {
  const model =
    event.hook_event_name === ClaudeHookEventName.SessionStart
      ? event.model
      : event.hook_event_name === ClaudeHookEventName.PostModelSwitch
        ? event.to_model
        : undefined;
  const nextModel = model?.slice(0, HARNESS_EVENT_LABEL_MAX_CHARS);
  const nextMode = event.permission_mode?.slice(
    0,
    HARNESS_EVENT_LABEL_MAX_CHARS,
  );
  const nextEffort = event.effort?.level?.slice(
    0,
    HARNESS_EVENT_LABEL_MAX_CHARS,
  );
  const patch: SessionSettingsPatch = {
    ...(nextModel && nextModel !== session.model ? { model: nextModel } : {}),
    ...(nextMode && nextMode !== session.permissionMode
      ? { permissionMode: nextMode }
      : {}),
    ...(nextEffort && nextEffort !== session.effortLevel
      ? { effortLevel: nextEffort }
      : {}),
  };
  if (Object.keys(patch).length === 0) return;
  await database
    .update(assessmentAgentSession)
    .set(patch)
    .where(eq(assessmentAgentSession.id, session.id));
}

// The child is looked up without reopening it, since its SubagentStop has usually
// closed it already; a result that beat the child's own hooks creates it.
async function patchSubagentSession({
  event,
  assessmentId,
  provider,
  database,
}: PatchSubagentSessionInput): Promise<void> {
  if (
    event.hook_event_name !== ClaudeHookEventName.PostToolUse ||
    event.tool_name !== HARNESS_CLAUDE_AGENT_TOOL_NAME
  ) {
    return;
  }
  const patch = toSubagentSessionPatch(
    event.tool_response ?? event.tool_output,
  );
  if (!patch) return;

  const [existing] = await database
    .select({ id: assessmentAgentSession.id })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        eq(assessmentAgentSession.providerSessionId, event.session_id),
        eq(assessmentAgentSession.agentId, patch.agentId),
      ),
    )
    .limit(1);
  const child =
    existing ??
    (await ensureHarnessAgentSession({
      assessmentId,
      session: {
        providerSessionId: event.session_id,
        provider,
        worktreePath: event.cwd,
        agentId: patch.agentId,
        agentType:
          readStringField(event.tool_input, "subagent_type")?.slice(
            0,
            HARNESS_EVENT_LABEL_MAX_CHARS,
          ) ?? undefined,
      },
      database,
    }));
  if (!child) return;

  await database
    .update(assessmentAgentSession)
    .set({
      parentToolUseId: event.tool_use_id ?? null,
      ...(patch.model === null ? {} : { model: patch.model }),
      ...(patch.inputTokens === null ? {} : { inputTokens: patch.inputTokens }),
      ...(patch.outputTokens === null
        ? {}
        : { outputTokens: patch.outputTokens }),
      ...(patch.cacheReadTokens === null
        ? {}
        : { cacheReadTokens: patch.cacheReadTokens }),
      ...(patch.cacheCreationTokens === null
        ? {}
        : { cacheCreationTokens: patch.cacheCreationTokens }),
      ...(patch.totalDurationMs === null
        ? {}
        : { totalDurationMs: patch.totalDurationMs }),
    })
    .where(eq(assessmentAgentSession.id, child.id));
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
  disclosureVersion,
  acceptedAt,
}: IngestClaudeHookEventInput): Promise<SessionEventIngestResult> {
  if (!shouldIngestClaudeHookEvent({ event, disclosureVersion })) {
    return NOTHING_INGESTED;
  }
  const isFullHookSet = disclosureVersion >= AssessmentDisclosureVersion.V5;
  const hasEditLedger = disclosureVersion >= AssessmentDisclosureVersion.V6;

  const result = await db.transaction(async (tx) => {
    const session = await ensureHarnessAgentSession({
      assessmentId,
      session: {
        providerSessionId: event.session_id,
        provider,
        worktreePath: event.cwd,
        agentId: event.agent_id,
        agentType: event.agent_type?.slice(0, HARNESS_EVENT_LABEL_MAX_CHARS),
      },
      database: tx,
    });
    if (!session) return NOTHING_INGESTED;

    if (isFullHookSet) {
      await updateSessionSettings({ event, session, database: tx });
    }

    // Not gated on the event inserting: a proposal records no session event, and
    // the ledger merge already makes a redelivered edit a no-op.
    const edit = await mapClaudeEditHook({
      event,
      receivedAt,
      disclosureVersion,
    });
    if (edit) {
      await recordCodeEdit({
        assessmentId,
        agentSessionId: session.id,
        worktreeId: session.worktreeId,
        provider,
        edit,
        database: tx,
      });
    }

    const stopMetrics = await computeStopMetrics({
      event,
      session,
      assessmentId,
      receivedAt,
      database: tx,
    });
    const compactionDurationMs = await computeCompactionDurationMs({
      event,
      session,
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
      compactionDurationMs,
      disclosureVersion,
      provider,
    });

    const ingest = await recordSessionEvents({
      emitter: { source: SessionEventSource.Harness, assessmentId, acceptedAt },
      events: mapped.sessionEvents,
      sentAt: receivedAt,
      receivedAt,
      preRejectedCount: 0,
      resolvedRefs: {
        agentSessionIds: new Set([session.id]),
        worktreeIds: new Set([session.worktreeId]),
      },
      database: tx,
    });

    if (ingest.acceptedCount > 0 && mapped.transcriptEntries.length > 0) {
      const [maxRow] = await tx
        .select({ value: max(assessmentAgentMessage.ordinal) })
        .from(assessmentAgentMessage)
        .where(eq(assessmentAgentMessage.agentSessionId, session.id));
      const priorMaxOrdinal = maxRow?.value ?? null;
      const base = (priorMaxOrdinal ?? -1) + 1;
      await recordAgentTranscript({
        sandboxAssessmentId: assessmentId,
        entries: mapped.transcriptEntries.map((entry) => ({
          ...entry,
          ordinal: base + entry.ordinal,
        })),
        knownSessions: new Map([
          [
            session.id,
            { status: session.status, title: session.title, priorMaxOrdinal },
          ],
        ]),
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

    if (isFullHookSet && ingest.acceptedCount > 0) {
      await patchSubagentSession({
        event,
        assessmentId,
        provider,
        database: tx,
      });
    }

    if (
      hasEditLedger &&
      ingest.acceptedCount > 0 &&
      TURN_END_HOOK_EVENTS.includes(event.hook_event_name)
    ) {
      await rejectPendingCodeEdits({
        agentSessionId: session.id,
        resolvedAt: receivedAt,
        database: tx,
      });
    }

    return ingest;
  });

  // Not awaited: the hook route holds the candidate's Claude turn open until it
  // answers, and the publish never rejects.
  if (result.acceptedCount > 0) {
    void sendActivityMetricsRollup({ assessmentId, receivedAt });
    void publishAssessmentActivitySignal({
      assessmentId,
      source: AssessmentActivitySignalSource.Harness,
    });
  }
  return result;
}
