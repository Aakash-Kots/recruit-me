import { WORKBENCH_TELEMETRY_MAX_DURATION_MS } from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { claudeHookEventSchema, type ClaudeHookEvent } from "@/lib/schemas";
import type { HarnessStopMetrics, MappedClaudeHookEvent } from "@/lib/types/harness";
import { readConnection } from "../runtime/connection.ts";
import { withFileLock } from "../runtime/file-lock.ts";
import { assessmentPaths } from "../runtime/paths.ts";
import { readStdin } from "../runtime/read-stdin.ts";
import { flushSpool } from "../spool/flush-spool.ts";
import {
  appendSpoolLines,
  SpoolLineKind,
  type SpoolLine,
} from "../spool/spool-file.ts";
import {
  emptySessionState,
  readSessions,
  writeSessions,
  type AssessmentSessions,
  type SessionState,
} from "../session/session-state.ts";
import { enrichStopMapping } from "../transcript/enrich-stop-mapping.ts";
import {
  readTurnEnrichment,
  type TurnEnrichment,
} from "../transcript/read-turn-enrichment.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildHookSpoolInput = {
  event: ClaudeHookEvent;
  receivedAt: Date;
  /** This assessment's session state as read before the hook. */
  sessions: AssessmentSessions;
  /** Transcript enrichment for a Stop, or null when unread or unavailable. */
  enrichment: TurnEnrichment | null;
};

/** The spool lines one hook produces and the session state to persist first. */
type HookSpoolResult = {
  spoolLines: SpoolLine[];
  nextSessions: AssessmentSessions;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STOP_EVENTS = [ClaudeHookEventName.Stop, ClaudeHookEventName.StopFailure];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A hook carries no turn timing, so a Stop's duration is the wall time since its
// prompt landed locally and its tool count is what this session tallied for it.
function computeStopMetrics(
  session: SessionState,
  event: ClaudeHookEvent,
  nowMs: number,
): HarnessStopMetrics {
  const zero: HarnessStopMetrics = { durationMs: 0, toolUseCount: 0 };
  if (!STOP_EVENTS.includes(event.hook_event_name) || !event.prompt_id) {
    return zero;
  }
  const timing = session.prompts[event.prompt_id];
  if (timing === undefined) return zero;
  return {
    durationMs: Math.min(
      Math.max(nowMs - timing.submittedAtMs, 0),
      WORKBENCH_TELEMETRY_MAX_DURATION_MS,
    ),
    toolUseCount: timing.toolCount,
  };
}

// Folds the prompt timing and turn count this event advances; the returned state
// is persisted before its rows are spooled so an ordinal is never reused.
function advanceSession(
  session: SessionState,
  event: ClaudeHookEvent,
  nowMs: number,
): SessionState {
  switch (event.hook_event_name) {
    case ClaudeHookEventName.UserPromptSubmit:
      if (!event.prompt_id) return session;
      return {
        ...session,
        prompts: {
          ...session.prompts,
          [event.prompt_id]: { submittedAtMs: nowMs, toolCount: 0 },
        },
      };
    case ClaudeHookEventName.PostToolUse:
    case ClaudeHookEventName.PostToolUseFailure: {
      const timing = event.prompt_id
        ? session.prompts[event.prompt_id]
        : undefined;
      if (event.prompt_id === undefined || timing === undefined) return session;
      return {
        ...session,
        prompts: {
          ...session.prompts,
          [event.prompt_id]: { ...timing, toolCount: timing.toolCount + 1 },
        },
      };
    }
    case ClaudeHookEventName.Stop:
    case ClaudeHookEventName.StopFailure: {
      const prompts = { ...session.prompts };
      if (event.prompt_id) delete prompts[event.prompt_id];
      return { ...session, turnCount: session.turnCount + 1, prompts };
    }
    default:
      return session;
  }
}

function toSpoolLines(
  mapped: MappedClaudeHookEvent,
  providerSessionId: string,
  worktreePath: string | undefined,
): SpoolLine[] {
  return [
    ...mapped.sessionEvents.map(
      (event): SpoolLine => ({
        kind: SpoolLineKind.Event,
        providerSessionId,
        worktreePath,
        event,
      }),
    ),
    ...mapped.transcriptEntries.map(
      (entry): SpoolLine => ({
        kind: SpoolLineKind.Transcript,
        providerSessionId,
        worktreePath,
        entry,
      }),
    ),
  ];
}

// /////////////////////////////////////////////
/* Core */
// /////////////////////////////////////////////

// Pure so the whole map/enrich/offset/advance path is testable without stdin or
// disk: the caller reads state and enrichment, this decides the rows and ordinals.
/** Map one hook into spool lines and the session state to persist before them. */
export async function buildHookSpool({
  event,
  receivedAt,
  sessions,
  enrichment,
}: BuildHookSpoolInput): Promise<HookSpoolResult> {
  const nowMs = receivedAt.getTime();
  const providerSessionId = event.session_id;
  const current = sessions[providerSessionId] ?? emptySessionState();
  const worktreePath = current.worktreePath ?? event.cwd;

  const stopMetrics = computeStopMetrics(current, event, nowMs);
  const baseMapped = await mapClaudeHookEvent({
    event,
    receivedAt,
    agentSessionId: providerSessionId,
    // The server stamps the real worktree db id; this placeholder is remapped.
    worktreeId: providerSessionId,
    sessionTurnCount: current.turnCount,
    stopMetrics,
    compactionDurationMs: null,
    // The CLI registers only the turn-lifecycle hooks a V3 disclosure covers.
    disclosureVersion: AssessmentDisclosureVersion.V3,
    // The CLI captures Claude Code locally; the shared route detects Copilot from
    // the request User-Agent, a signal the on-device CLI never sees.
    provider: AgentProviderKind.ClaudeCode,
  });
  const mapped =
    enrichment === null ? baseMapped : enrichStopMapping(baseMapped, enrichment);

  const base = current.nextOrdinal;
  const offset = mapped.transcriptEntries.map((entry) => ({
    ...entry,
    ordinal: base + entry.ordinal,
  }));

  const advanced = advanceSession(
    { ...current, worktreePath, nextOrdinal: base + offset.length },
    event,
    nowMs,
  );

  return {
    spoolLines: toSpoolLines(
      { ...mapped, transcriptEntries: offset },
      providerSessionId,
      worktreePath,
    ),
    nextSessions: { ...sessions, [providerSessionId]: advanced },
  };
}

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Maps one hook on-device, redacts, spools it durably, then attempts a flush.
// It never throws and always resolves: a hook that fails must not stall the turn.
/** Handle one Claude Code hook: map it, spool it, and flush what it can. */
export async function runHook(assessmentId: string): Promise<void> {
  const raw: unknown = JSON.parse(await readStdin());
  const parsed = claudeHookEventSchema.safeParse(raw);
  if (!parsed.success) return;
  const event = parsed.data;

  // A subagent's hooks would double-count a turn; the CLI keeps no child
  // sessions, so only the top-level agent's are telemetry.
  if (event.agent_id) return;

  const connection = await readConnection(assessmentId);
  if (connection === null) return;

  const transcriptPath = readStringField(raw, "transcript_path") ?? undefined;

  const { lockFile } = assessmentPaths(assessmentId);
  await withFileLock({ lockFile }, async () => {
    const receivedAt = new Date();
    const sessions = await readSessions(assessmentId);
    const enrichment =
      event.hook_event_name === ClaudeHookEventName.Stop
        ? await readTurnEnrichment(transcriptPath)
        : null;

    const { spoolLines, nextSessions } = await buildHookSpool({
      event,
      receivedAt,
      sessions,
      enrichment,
    });

    // Persisted before the append so a crash leaves an ordinal gap, never a reuse.
    await writeSessions(assessmentId, nextSessions);
    await appendSpoolLines(assessmentId, spoolLines);
    await flushSpool(connection);
  });
}
