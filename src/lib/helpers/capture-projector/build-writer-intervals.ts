import { CAPTURE_MCP_TOOL_PREFIX } from "@/lib/constants/capture";
import { HARNESS_CLAUDE_BASH_TOOL_NAME } from "@/lib/constants/harness";
import { AgentSpanKind } from "@/lib/enums/capture";
import {
  ClaudeAgentToolStatus,
  ClaudeHookEventName,
} from "@/lib/enums/harness";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import type {
  AgentSessionRow,
  AgentSpanRow,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedHookEvent,
  WriterInterval,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildWriterIntervalsInput = {
  /** The sessions linked to one checkout, sub-agents included. */
  sessionIds: ReadonlySet<string>;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spans: readonly AgentSpanRow[];
};

type WriterContext = BuildWriterIntervalsInput & {
  asyncAgentIds: ReadonlySet<string>;
};

type ToWriterIntervalInput = {
  span: AgentSpanRow;
  context: WriterContext;
};

type ToBackgroundEndInput = {
  span: AgentSpanRow;
  taskId: string | null;
  topSession: AgentSessionRow | undefined;
  context: WriterContext;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isBackgroundShell(span: AgentSpanRow): boolean {
  if (span.detail.kind !== AgentSpanKind.ToolCall) return false;
  const { input, backgroundTaskId } = span.detail;
  return (
    backgroundTaskId !== null ||
    (typeof input === "object" &&
      input !== null &&
      !Array.isArray(input) &&
      input.run_in_background === true)
  );
}

// A Stop that lists background tasks but not this one shows it finished; with
// no task id or no such Stop, it may have run until the session's last hook.
function toBackgroundEnd({
  span,
  taskId,
  topSession,
  context,
}: ToBackgroundEndInput): Date | null {
  const finishedAt =
    taskId === null
      ? undefined
      : context.events.find(
          (event) =>
            event.payload.hook_event_name === ClaudeHookEventName.Stop &&
            event.payload.background_tasks !== undefined &&
            !event.payload.background_tasks.some(({ id }) => id === taskId) &&
            context.sessions.sessionIdByEventId.get(event.id) ===
              topSession?.id &&
            event.occurredAt >= span.startedAt,
        )?.occurredAt;
  return finishedAt ?? topSession?.endedAt ?? null;
}

function toWriterInterval({
  span,
  context,
}: ToWriterIntervalInput): WriterInterval | null {
  const session = context.sessions.rows.find(({ id }) => id === span.sessionId);
  const topSession = session?.parentSessionId
    ? context.sessions.rows.find(({ id }) => id === session.parentSessionId)
    : session;
  const turn = context.turns.rows.find(({ id }) => id === span.turnId);
  const writer: WriterInterval = {
    spanId: span.id,
    sessionId: span.sessionId,
    turnId: span.turnId,
    command: null,
    startedAt: span.startedAt,
    endedAt: span.endedAt,
  };

  if (span.detail.kind === AgentSpanKind.Subagent) {
    const { agentId } = span.detail;
    if (!context.asyncAgentIds.has(agentId)) return null;
    // The launch span sits on the parent; the writer is the sub-agent itself.
    const subagent = context.sessions.rows.find(
      (row) =>
        row.parentSessionId === span.sessionId &&
        row.providerSessionId === agentId,
    );
    return {
      ...writer,
      sessionId: subagent?.id ?? span.sessionId,
      endedAt: span.endedAt ?? topSession?.endedAt ?? null,
    };
  }

  if (span.detail.kind !== AgentSpanKind.ToolCall || span.toolName === null) {
    return null;
  }
  const isShell = span.toolName === HARNESS_CLAUDE_BASH_TOOL_NAME;
  if (!isShell && !span.toolName.startsWith(CAPTURE_MCP_TOOL_PREFIX)) {
    return null;
  }
  const command = isShell
    ? readStringField(span.detail.input, "command")
    : null;
  if (isShell && isBackgroundShell(span)) {
    return {
      ...writer,
      command,
      endedAt: toBackgroundEnd({
        span,
        taskId: span.detail.backgroundTaskId,
        topSession,
        context,
      }),
    };
  }
  // Without a Pre or a duration the call's start is unknown, so it may have run
  // since its turn opened.
  return {
    ...writer,
    command,
    startedAt:
      span.detail.hasPreHook || span.detail.durationMs !== null
        ? span.startedAt
        : (turn?.startedAt ?? span.startedAt),
    endedAt: span.endedAt ?? turn?.endedAt ?? topSession?.endedAt ?? null,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Edit tools are left out: their writes arrive as edit changes of their own.
/** The shell calls, MCP calls and background sub-agents that could have written to one checkout, each over its live stretch. */
export function buildWriterIntervals(
  input: BuildWriterIntervalsInput,
): WriterInterval[] {
  const asyncAgentIds = new Set(
    input.events.flatMap(({ payload }) =>
      payload.hook_event_name === ClaudeHookEventName.PostToolUse &&
      payload.agent_result?.status === ClaudeAgentToolStatus.AsyncLaunched
        ? [payload.agent_result.agentId]
        : [],
    ),
  );
  const context = { ...input, asyncAgentIds };
  return input.spans.flatMap((span) => {
    if (!input.sessionIds.has(span.sessionId)) return [];
    const writer = toWriterInterval({ span, context });
    return writer ? [writer] : [];
  });
}
