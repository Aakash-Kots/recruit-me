import { WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS } from "@/lib/constants/workbench";
import { AgentProviderKind, TelemetrySendOutcomeKind } from "@/lib/enums/workbench";
import { classifyTelemetryResponse } from "@/lib/helpers/workbench/classify-telemetry-response";
import type {
  AgentTranscriptEntryInput,
  HarnessSessionInput,
  HarnessTelemetryBatch,
  SessionEventInput,
} from "@/lib/schemas";
import type { HarnessConnectionRecord } from "../runtime/connection.ts";
import type { FlushStatusRecord } from "../runtime/status.ts";
import { writeStatus } from "../runtime/status.ts";
import {
  readSpoolLines,
  rewriteSpool,
  SpoolLineKind,
  type SpoolLine,
} from "./spool-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PostResult = {
  status: number;
  retryAfter: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TELEMETRY_PATH = "/api/harness/telemetry";
const TELEMETRY_TIMEOUT_MS = 10_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The batch schema caps events and transcript at the same ceiling, so one head
// slice of that many lines can never overflow either half.
function toBatch(lines: readonly SpoolLine[]): HarnessTelemetryBatch {
  const events: SessionEventInput[] = [];
  const transcript: AgentTranscriptEntryInput[] = [];
  const sessionsById = new Map<string, HarnessSessionInput>();

  for (const line of lines) {
    if (line.kind === SpoolLineKind.Event) events.push(line.event);
    else transcript.push(line.entry);
    if (!sessionsById.has(line.providerSessionId)) {
      sessionsById.set(line.providerSessionId, {
        providerSessionId: line.providerSessionId,
        provider: AgentProviderKind.ClaudeCode,
        ...(line.worktreePath === undefined
          ? {}
          : { worktreePath: line.worktreePath }),
        // Redaction ran on this machine before the line was spooled, so the
        // server records the fact and its own edge redaction stays idempotent.
        redactedOnDevice: true,
      });
    }
  }

  return {
    sentAt: new Date().toISOString(),
    events,
    transcript,
    sessions: [...sessionsById.values()],
  };
}

// Status-first and never read as JSON: any answer a proxy returns is one the
// classifier can act on, where parsing an HTML error page would throw instead.
async function postBatch(
  connection: HarnessConnectionRecord,
  batch: HarnessTelemetryBatch,
): Promise<PostResult> {
  const response = await fetch(`${connection.apiOrigin}${TELEMETRY_PATH}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${connection.pushToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(batch),
    signal: AbortSignal.timeout(TELEMETRY_TIMEOUT_MS),
  });
  await response.body?.cancel();
  return {
    status: response.status,
    retryAfter: response.headers.get("Retry-After"),
  };
}

// /////////////////////////////////////////////
/* Flush */
// /////////////////////////////////////////////

// Drains the spool head batch by batch until it empties or one batch cannot be
// accepted, so an hour offline catches up in a single run. Caller holds the lock.
/** Flush spooled telemetry to the ingest edge and return the resulting status. */
export async function flushSpool(
  connection: HarnessConnectionRecord,
): Promise<FlushStatusRecord> {
  const status: FlushStatusRecord = {
    lastFlushAt: null,
    lastStatus: null,
    lastDropReason: null,
    lastFlushedCount: 0,
  };

  // A closed window rejects every batch, so an expired token drops the spool
  // rather than posting bytes that can only come back 401.
  if (connection.pushExpiresAt <= Date.now()) {
    await rewriteSpool(connection.assessmentId, []);
    const expired = {
      ...status,
      lastDropReason: "push token expired; reconnect from the assessment page.",
    };
    await writeStatus(connection.assessmentId, expired);
    return expired;
  }

  let remaining = await readSpoolLines(connection.assessmentId);
  let result = status;

  while (remaining.length > 0) {
    const head = remaining.slice(0, WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS);
    const rest = remaining.slice(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS);

    const post = await postBatch(connection, toBatch(head)).catch(() => null);
    if (post === null) {
      // Nothing answered: keep the spool intact for the next hook to retry.
      result = {
        ...result,
        lastStatus: null,
        lastDropReason: "no response from the ingest endpoint; will retry.",
      };
      break;
    }

    const outcome = classifyTelemetryResponse({
      status: post.status,
      retryAfter: post.retryAfter,
    });

    if (outcome.kind === TelemetrySendOutcomeKind.Accepted) {
      remaining = rest;
      await rewriteSpool(connection.assessmentId, remaining);
      result = {
        lastFlushAt: new Date().toISOString(),
        lastStatus: post.status,
        lastDropReason: null,
        lastFlushedCount: result.lastFlushedCount + head.length,
      };
      continue;
    }

    if (outcome.kind === TelemetrySendOutcomeKind.Stop) {
      await rewriteSpool(connection.assessmentId, []);
      result = {
        ...result,
        lastStatus: post.status,
        lastDropReason: "token expired or the assessment window closed.",
      };
      break;
    }

    if (outcome.kind === TelemetrySendOutcomeKind.Drop) {
      remaining = rest;
      await rewriteSpool(connection.assessmentId, remaining);
      result = {
        ...result,
        lastStatus: post.status,
        lastDropReason: "the ingest endpoint rejected a batch as malformed.",
      };
      continue;
    }

    // Retry: leave the spool intact and let the next hook try again.
    result = {
      ...result,
      lastStatus: post.status,
      lastDropReason: "the ingest endpoint is unavailable; will retry.",
    };
    break;
  }

  await writeStatus(connection.assessmentId, result);
  return result;
}
