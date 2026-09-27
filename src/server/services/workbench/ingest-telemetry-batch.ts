import {
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
import { shouldRecordWorkbenchPrompts } from "@/lib/helpers/workbench/should-record-workbench-prompts";
import type {
  AgentTranscriptEntryInput,
  HarnessSessionInput,
  SessionEventInput,
} from "@/lib/schemas";
import type {
  SessionEventEmitter,
  SessionEventIngestResult,
} from "@/lib/types/workbench";
import { db } from "@/server/db/client";
import { ensureHarnessAgentSession } from "@/server/services/harness/ensure-harness-agent-session";
import { recordRedactedOnDeviceNotes } from "@/server/services/harness/record-redacted-on-device-notes";
import { recordAgentTranscript } from "@/server/services/workbench/record-agent-transcript";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { recordWorkbenchPrompts } from "@/server/services/workbench/record-workbench-prompts";
import { sendWorkbenchMetricsRollup } from "@/server/services/workbench/send-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestTelemetryBatchInput = {
  emitter: SessionEventEmitter;
  events: SessionEventInput[];
  transcript: AgentTranscriptEntryInput[];
  /** Provider-named sessions the batch references; empty for the sandbox daemon. */
  sessions: HarnessSessionInput[];
  sentAt: Date;
  receivedAt: Date;
  /** Events the edge already rejected at parse time, folded into the result. */
  preRejectedCount: number;
  // A hook client posts once per tool call and must not wait on Inngest; the
  // rollup swallows its own failures, so firing it unawaited loses nothing.
  /** Fire the metrics rollup without awaiting it, for a latency-sensitive caller. */
  deferRollup?: boolean;
};

// The db ids one provider-named session resolved to, so a pushed event can be
// pointed at both the session row and the worktree row it must reference.
type EnsuredSessionRef = {
  agentSessionId: string;
  worktreeId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A harness names sessions by provider id, not the db ids an event row must
// reference; anything the upsert map does not cover stays as-is and is dropped
// downstream as an unknown session. The CLI stamps its provider id as a worktree
// placeholder, so the same map resolves the real worktree the server created.
function remapEventSession(
  event: SessionEventInput,
  providerToDbId: ReadonlyMap<string, EnsuredSessionRef>,
): SessionEventInput {
  // Every event that names an agent session also carries a required worktree, so
  // a null-worktree event never has an agent session to remap either.
  if (event.worktreeId === null) return event;

  const worktreeId =
    providerToDbId.get(event.worktreeId)?.worktreeId ?? event.worktreeId;
  if (event.agentSessionId === null) return { ...event, worktreeId };
  const ref = providerToDbId.get(event.agentSessionId);
  return ref === undefined
    ? { ...event, worktreeId }
    : { ...event, agentSessionId: ref.agentSessionId, worktreeId };
}

// The same redacted, capped string must land in the prompt event and its
// transcript row so pair-prompts-to-transcript can match them by text.
function prepareHarnessEvent(
  event: SessionEventInput,
  providerToDbId: ReadonlyMap<string, EnsuredSessionRef>,
): SessionEventInput {
  const remapped = remapEventSession(event, providerToDbId);
  if (remapped.kind !== AssessmentSessionEventKind.PromptSubmitted) {
    return remapped;
  }
  const stored = toStoredPromptText(remapped.payload.text);
  return {
    ...remapped,
    payload: {
      ...remapped.payload,
      text: stored.text,
      textTruncated: stored.textTruncated,
    },
  };
}

function prepareHarnessTranscriptEntry(
  entry: AgentTranscriptEntryInput,
  providerToDbId: ReadonlyMap<string, EnsuredSessionRef>,
): AgentTranscriptEntryInput {
  const agentSessionId =
    providerToDbId.get(entry.agentSessionId)?.agentSessionId ??
    entry.agentSessionId;
  const inner =
    entry.entry.kind === AgentTranscriptEntryKind.UserPrompt
      ? { ...entry.entry, text: toStoredPromptText(entry.entry.text).text }
      : entry.entry;
  return { ...entry, agentSessionId, entry: inner };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction so a session's events and its transcript rows land together:
// the browser never sees a rollup a stored row cannot explain. The rollup runs
// after commit so it never works against state the batch has not yet written.
/** Store one emitter's telemetry batch, then enqueue a metrics rollup when it accepted anything. */
export async function ingestTelemetryBatch({
  emitter,
  events,
  transcript,
  sessions,
  sentAt,
  receivedAt,
  preRejectedCount,
  deferRollup = false,
}: IngestTelemetryBatchInput): Promise<SessionEventIngestResult> {
  const { assessmentId } = emitter;
  const isHarness = emitter.source === SessionEventSource.Harness;

  const ingest = await db.transaction(async (tx) => {
    // Sessions are upserted first so the event and transcript rows that follow
    // can reference the db ids they resolve to.
    const providerToDbId = new Map<string, EnsuredSessionRef>();
    const redactedSessionIds: string[] = [];
    for (const session of sessions) {
      const ensured = await ensureHarnessAgentSession({
        assessmentId,
        session,
        database: tx,
      });
      if (!ensured) continue;
      providerToDbId.set(session.providerSessionId, {
        agentSessionId: ensured.id,
        worktreeId: ensured.worktreeId,
      });
      if (session.redactedOnDevice) redactedSessionIds.push(ensured.id);
    }

    const preparedEvents = isHarness
      ? events.map((event) => prepareHarnessEvent(event, providerToDbId))
      : events;
    const preparedTranscript = isHarness
      ? transcript.map((entry) =>
          prepareHarnessTranscriptEntry(entry, providerToDbId),
        )
      : transcript;

    const ensuredRefs = [...providerToDbId.values()];
    const result = await recordSessionEvents({
      emitter,
      events: preparedEvents,
      sentAt,
      receivedAt,
      preRejectedCount,
      resolvedRefs: {
        agentSessionIds: new Set(ensuredRefs.map((ref) => ref.agentSessionId)),
        worktreeIds: new Set(ensuredRefs.map((ref) => ref.worktreeId)),
      },
      database: tx,
    });
    await recordAgentTranscript({
      sandboxAssessmentId: assessmentId,
      entries: preparedTranscript,
      database: tx,
    });
    // A once-per-session note recording that the CLI scrubbed this session's
    // text on-device before it was pushed, for the recruiter surface to show.
    await recordRedactedOnDeviceNotes({
      agentSessionIds: redactedSessionIds,
      occurredAt: receivedAt,
      database: tx,
    });
    // Prompt rows are materialized here, not scored: the judge runs once per
    // session after submission, when the whole conversation is in.
    if (
      shouldRecordWorkbenchPrompts({
        acceptedCount: result.acceptedCount,
        events: preparedEvents,
      })
    ) {
      await recordWorkbenchPrompts({ assessmentId, database: tx });
    }
    return result;
  });

  if (ingest.acceptedCount > 0) {
    const rollup = sendWorkbenchMetricsRollup({ assessmentId, receivedAt });
    if (!deferRollup) await rollup;
  }

  return ingest;
}
