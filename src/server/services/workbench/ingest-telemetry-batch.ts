import {
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A harness names sessions by provider id, not the db id an event row must
// reference; anything the upsert map does not cover stays as-is and is dropped
// downstream as an unknown session.
function remapEventSession(
  event: SessionEventInput,
  providerToDbId: ReadonlyMap<string, string>,
): SessionEventInput {
  if (event.agentSessionId === null) return event;
  const dbId = providerToDbId.get(event.agentSessionId);
  if (dbId === undefined) return event;
  return { ...event, agentSessionId: dbId };
}

// The same redacted, capped string must land in the prompt event and its
// transcript row so pair-prompts-to-transcript can match them by text.
function prepareHarnessEvent(
  event: SessionEventInput,
  providerToDbId: ReadonlyMap<string, string>,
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
  providerToDbId: ReadonlyMap<string, string>,
): AgentTranscriptEntryInput {
  const agentSessionId =
    providerToDbId.get(entry.agentSessionId) ?? entry.agentSessionId;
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
    const providerToDbId = new Map<string, string>();
    for (const session of sessions) {
      const ensured = await ensureHarnessAgentSession({
        assessmentId,
        session,
        database: tx,
      });
      if (ensured) providerToDbId.set(session.providerSessionId, ensured.id);
    }

    const preparedEvents = isHarness
      ? events.map((event) => prepareHarnessEvent(event, providerToDbId))
      : events;
    const preparedTranscript = isHarness
      ? transcript.map((entry) =>
          prepareHarnessTranscriptEntry(entry, providerToDbId),
        )
      : transcript;

    const result = await recordSessionEvents({
      emitter,
      events: preparedEvents,
      sentAt,
      receivedAt,
      preRejectedCount,
      database: tx,
    });
    await recordAgentTranscript({
      sandboxAssessmentId: assessmentId,
      entries: preparedTranscript,
      database: tx,
    });
    // Prompt rows are materialized here, not scored: the judge runs once per
    // session after submission, when the whole conversation is in.
    await recordWorkbenchPrompts({ assessmentId, database: tx });
    return result;
  });

  if (ingest.acceptedCount > 0) {
    const rollup = sendWorkbenchMetricsRollup({ assessmentId, receivedAt });
    if (!deferRollup) await rollup;
  }

  return ingest;
}
