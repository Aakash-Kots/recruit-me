import {
  CAPTURE_AGENT_SPAN_NAMESPACE,
  CAPTURE_OUTPUT_TAIL_CHARS,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { HARNESS_CLAUDE_BASH_TOOL_NAME } from "@/lib/constants/harness";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  CaptureBodyField,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { pairPermissions } from "@/lib/helpers/capture-projector/pair-permissions";
import { readEventBody } from "@/lib/helpers/capture-projector/read-event-body";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import { toVerificationCategory } from "@/lib/helpers/capture-projector/to-verification-category";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { toCwdRelativePath } from "@/lib/helpers/harness/to-cwd-relative-path";
import type { CaptureJson } from "@/lib/schemas";
import type {
  AgentSpanRow,
  CaptureBodyContents,
  PermissionDenial,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedHookEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectSpansInput = {
  scopeId: string;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  bodies: CaptureBodyContents;
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
};

type SpanContext = {
  scopeId: string;
  bodies: CaptureBodyContents;
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  /** A sub-agent session's launch span, which parents every span it holds. */
  parentSpanIdBySessionId: ReadonlyMap<string, string | null>;
};

// The columns an event's place decides: its session, turn and parent span.
type SpanOwner = Pick<
  AgentSpanRow,
  "scopeId" | "projectorVersion" | "sessionId" | "turnId" | "parentSpanId"
>;

type ToSpanOwnerInput = {
  context: SpanContext;
  event: ProjectedHookEvent;
};

type ToTargetPathsInput = {
  toolInput: CaptureJson;
  cwd: string | undefined;
};

type ProjectGroupedSpansInput = {
  context: SpanContext;
  events: readonly ProjectedHookEvent[];
};

type PairedEvents = {
  opening: ProjectedHookEvent;
  closing: ProjectedHookEvent | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOOL_HOOK_NAMES: ReadonlySet<ClaudeHookEventName> = new Set([
  ClaudeHookEventName.PreToolUse,
  ClaudeHookEventName.PostToolUse,
  ClaudeHookEventName.PostToolUseFailure,
]);

// Edit tools name their file in `file_path` or `notebook_path`; search tools in `path`.
const TARGET_PATH_FIELDS: readonly string[] = [
  "file_path",
  "notebook_path",
  "path",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSpanOwner({ context, event }: ToSpanOwnerInput): SpanOwner | null {
  const sessionId = context.sessions.sessionIdByEventId.get(event.id);
  if (sessionId === undefined) return null;
  return {
    scopeId: context.scopeId,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    sessionId,
    turnId: context.turns.turnIdByEventId.get(event.id) ?? null,
    parentSpanId: context.parentSpanIdBySessionId.get(sessionId) ?? null,
  };
}

function toTargetPaths({ toolInput, cwd }: ToTargetPathsInput): string[] {
  const paths = TARGET_PATH_FIELDS.flatMap((field) => {
    const path = toCwdRelativePath({
      absolutePath: readStringField(toolInput, field),
      cwd,
    });
    return path === null ? [] : [path];
  });
  return [...new Set(paths)].sort();
}

function toPointSpanId(event: ProjectedHookEvent): Promise<string> {
  return toCaptureRowId({
    namespace: CAPTURE_AGENT_SPAN_NAMESPACE,
    parts: [event.id],
  });
}

// Bash, MCP and Agent calls fire no PreToolUse, so most calls open at their
// Post, started its reported duration earlier.
async function projectToolCallSpans({
  context,
  events,
}: ProjectGroupedSpansInput): Promise<AgentSpanRow[]> {
  const keyed = await Promise.all(
    events
      .filter(({ payload }) => TOOL_HOOK_NAMES.has(payload.hook_event_name))
      .map(async (event) => ({
        event,
        spanId: await toToolCallSpanId({
          streamId: event.streamId,
          toolUseId:
            "tool_use_id" in event.payload
              ? (event.payload.tool_use_id ?? null)
              : null,
          eventId: event.id,
        }),
      })),
  );
  const groups = Map.groupBy(keyed, ({ spanId }) => spanId);
  return [...groups].flatMap(([spanId, group]): AgentSpanRow[] => {
    const pre = group.find(
      ({ event }) =>
        event.payload.hook_event_name === ClaudeHookEventName.PreToolUse,
    )?.event;
    const result = group.find(
      ({ event }) =>
        event.payload.hook_event_name !== ClaudeHookEventName.PreToolUse,
    )?.event;
    const opening = pre ?? result;
    if (!opening) return [];
    const owner = toSpanOwner({ context, event: opening });
    const openingPayload = opening.payload;
    const resultPayload = result?.payload;
    if (
      !owner ||
      !(
        openingPayload.hook_event_name === ClaudeHookEventName.PreToolUse ||
        openingPayload.hook_event_name === ClaudeHookEventName.PostToolUse ||
        openingPayload.hook_event_name ===
          ClaudeHookEventName.PostToolUseFailure
      )
    ) {
      return [];
    }
    const isSuccess =
      resultPayload?.hook_event_name === ClaudeHookEventName.PostToolUse;
    const isFailure =
      resultPayload?.hook_event_name === ClaudeHookEventName.PostToolUseFailure;
    const durationMs =
      isSuccess || isFailure ? (resultPayload.duration_ms ?? null) : null;
    const command =
      openingPayload.tool_name === HARNESS_CLAUDE_BASH_TOOL_NAME
        ? readStringField(openingPayload.tool_input, "command")
        : null;
    const verificationCategory =
      command === null ? null : toVerificationCategory(command);
    const outputText =
      result === undefined
        ? null
        : readEventBody({
            event: result,
            field: CaptureBodyField.ToolOutput,
            bodies: context.bodies,
          });
    const outcome = isSuccess
      ? resultPayload.interrupted
        ? AgentSpanOutcome.Interrupted
        : AgentSpanOutcome.Succeeded
      : isFailure
        ? resultPayload.is_interrupt || resultPayload.interrupted
          ? AgentSpanOutcome.Interrupted
          : AgentSpanOutcome.Failed
        : AgentSpanOutcome.Open;
    // The async Pre can land after its own Post, so the earlier of the two
    // starts the span.
    const resultStartMs =
      result === undefined
        ? null
        : result.occurredAt.getTime() - Math.round(durationMs ?? 0);
    const startMs = [pre?.occurredAt.getTime(), resultStartMs].filter(
      (time) => time !== undefined && time !== null,
    );
    const startedAt =
      startMs.length === 0
        ? opening.occurredAt
        : new Date(Math.min(...startMs));
    return [
      {
        ...owner,
        id: spanId,
        kind: AgentSpanKind.ToolCall,
        toolName: openingPayload.tool_name,
        toolUseId: openingPayload.tool_use_id ?? null,
        targetPaths: toTargetPaths({
          toolInput: openingPayload.tool_input,
          cwd: openingPayload.cwd,
        }),
        outcome,
        verificationCategory,
        startedAt,
        endedAt: result?.occurredAt ?? null,
        detail: {
          kind: AgentSpanKind.ToolCall,
          input:
            isSuccess || isFailure
              ? resultPayload.tool_input
              : openingPayload.tool_input,
          durationMs,
          hasPreHook: pre !== undefined,
          backgroundTaskId:
            isSuccess || isFailure
              ? (resultPayload.background_task_id ?? null)
              : null,
          outputTail:
            verificationCategory === null || outputText === null
              ? null
              : outputText.slice(-CAPTURE_OUTPUT_TAIL_CHARS),
        },
      },
    ];
  });
}

// Each closing hook pairs with the earliest unpaired opening before it under the
// same key; a closing hook with nothing to pair opens a span of its own.
function pairInOrder(
  events: readonly ProjectedHookEvent[],
  isOpening: (event: ProjectedHookEvent) => boolean,
): PairedEvents[] {
  const pending: ProjectedHookEvent[] = [];
  const paired: PairedEvents[] = [];
  for (const event of events) {
    if (isOpening(event)) {
      pending.push(event);
      continue;
    }
    const opening = pending.shift();
    paired.push(
      opening ? { opening, closing: event } : { opening: event, closing: null },
    );
  }
  return [...paired, ...pending.map((opening) => ({ opening, closing: null }))];
}

// A sub-agent's launch span sits on the parent session, beside the `Agent` call
// that started it; the sub-agent's own spans sit on its session.
async function projectSubagentSpans({
  context,
  events,
}: ProjectGroupedSpansInput): Promise<AgentSpanRow[]> {
  const lifecycle = events.filter(
    ({ payload }) =>
      (payload.hook_event_name === ClaudeHookEventName.SubagentStart ||
        payload.hook_event_name === ClaudeHookEventName.SubagentStop) &&
      payload.agent_id !== undefined,
  );
  const groups = Map.groupBy(
    lifecycle,
    ({ streamId, payload }) => `${streamId}|${payload.agent_id}`,
  );
  const spans = await Promise.all(
    [...groups.values()].map(async (group) => {
      const start = group.find(
        ({ payload }) =>
          payload.hook_event_name === ClaudeHookEventName.SubagentStart,
      );
      const stop = group.find(
        ({ payload }) =>
          payload.hook_event_name === ClaudeHookEventName.SubagentStop,
      );
      const opening = start ?? stop;
      const owner = opening ? toSpanOwner({ context, event: opening }) : null;
      const topSessionId = opening
        ? context.sessions.topSessionIdByStreamId.get(opening.streamId)
        : undefined;
      if (!opening || !owner || topSessionId === undefined) return null;
      const span: AgentSpanRow = {
        ...owner,
        id: await toPointSpanId(opening),
        sessionId: topSessionId,
        kind: AgentSpanKind.Subagent,
        toolName: null,
        toolUseId: null,
        targetPaths: [],
        outcome: null,
        verificationCategory: null,
        startedAt: opening.occurredAt,
        endedAt: stop?.occurredAt ?? null,
        detail: {
          kind: AgentSpanKind.Subagent,
          agentId: opening.payload.agent_id ?? "",
          agentType: opening.payload.agent_type ?? null,
        },
      };
      return span;
    }),
  );
  return spans.filter((span) => span !== null);
}

async function projectCompactionSpans({
  context,
  events,
}: ProjectGroupedSpansInput): Promise<AgentSpanRow[]> {
  const compactions = events.filter(
    ({ payload }) =>
      payload.hook_event_name === ClaudeHookEventName.PreCompact ||
      payload.hook_event_name === ClaudeHookEventName.PostCompact,
  );
  const pairs = [
    ...Map.groupBy(compactions, ({ streamId }) => streamId).values(),
  ].flatMap((streamEvents) =>
    pairInOrder(
      streamEvents,
      ({ payload }) =>
        payload.hook_event_name === ClaudeHookEventName.PreCompact,
    ),
  );
  const spans = await Promise.all(
    pairs.map(async ({ opening, closing }) => {
      const owner = toSpanOwner({ context, event: opening });
      const after = closing ?? opening;
      if (
        !owner ||
        !(
          opening.payload.hook_event_name === ClaudeHookEventName.PreCompact ||
          opening.payload.hook_event_name === ClaudeHookEventName.PostCompact
        )
      ) {
        return null;
      }
      const isCompleted =
        after.payload.hook_event_name === ClaudeHookEventName.PostCompact;
      const span: AgentSpanRow = {
        ...owner,
        id: await toPointSpanId(opening),
        kind: AgentSpanKind.Compaction,
        toolName: null,
        toolUseId: null,
        targetPaths: [],
        outcome: null,
        verificationCategory: null,
        startedAt: opening.occurredAt,
        endedAt: isCompleted ? after.occurredAt : null,
        detail: {
          kind: AgentSpanKind.Compaction,
          trigger: opening.payload.trigger,
          summaryChars:
            after.payload.hook_event_name === ClaudeHookEventName.PostCompact
              ? (after.payload.compact_summary_char_count ?? null)
              : null,
          preTokens: null,
        },
      };
      return span;
    }),
  );
  return spans.filter((span) => span !== null);
}

async function projectTaskSpans({
  context,
  events,
}: ProjectGroupedSpansInput): Promise<AgentSpanRow[]> {
  const taskEvents = events.flatMap((event) =>
    event.payload.hook_event_name === ClaudeHookEventName.TaskCreated ||
    event.payload.hook_event_name === ClaudeHookEventName.TaskCompleted
      ? [{ event, payload: event.payload }]
      : [],
  );
  const groups = Map.groupBy(
    taskEvents,
    ({ event, payload }) => `${event.streamId}|${payload.task_id}`,
  );
  const spans = await Promise.all(
    [...groups.values()].map(async (group) => {
      const created = group.find(
        ({ payload }) =>
          payload.hook_event_name === ClaudeHookEventName.TaskCreated,
      );
      const completed = group.find(
        ({ payload }) =>
          payload.hook_event_name === ClaudeHookEventName.TaskCompleted,
      );
      const opening = created ?? completed;
      const owner = opening
        ? toSpanOwner({ context, event: opening.event })
        : null;
      if (!opening || !owner) return null;
      const span: AgentSpanRow = {
        ...owner,
        id: await toPointSpanId(opening.event),
        kind: AgentSpanKind.Task,
        toolName: null,
        toolUseId: null,
        targetPaths: [],
        outcome: null,
        verificationCategory: null,
        startedAt: opening.event.occurredAt,
        endedAt: completed?.event.occurredAt ?? null,
        detail: {
          kind: AgentSpanKind.Task,
          taskId: opening.payload.task_id,
          subject: opening.payload.task_subject,
        },
      };
      return span;
    }),
  );
  return spans.filter((span) => span !== null);
}

// The instant hooks: a permission prompt, whose answer pairing fills in later,
// and the four that mark a moment and close at once.
async function projectPointSpans({
  context,
  events,
}: ProjectGroupedSpansInput): Promise<AgentSpanRow[]> {
  const spans = await Promise.all(
    events.map(async (event): Promise<AgentSpanRow | null> => {
      const owner = toSpanOwner({ context, event });
      if (!owner) return null;
      const { payload } = event;
      const instant = {
        ...owner,
        toolName: null,
        toolUseId: null,
        targetPaths: [],
        outcome: null,
        verificationCategory: null,
        startedAt: event.occurredAt,
        endedAt: event.occurredAt,
      };
      switch (payload.hook_event_name) {
        case ClaudeHookEventName.PermissionRequest:
          return {
            ...instant,
            id: await toPointSpanId(event),
            kind: AgentSpanKind.Permission,
            toolName: payload.tool_name,
            targetPaths: toTargetPaths({
              toolInput: payload.tool_input,
              cwd: payload.cwd,
            }),
            outcome: AgentSpanOutcome.Open,
            endedAt: null,
            detail: {
              kind: AgentSpanKind.Permission,
              input: payload.tool_input,
              deniedReason: null,
            },
          };
        case ClaudeHookEventName.ConfigChange:
          return {
            ...instant,
            id: await toPointSpanId(event),
            kind: AgentSpanKind.ConfigChange,
            detail: {
              kind: AgentSpanKind.ConfigChange,
              source: payload.source,
              filePath: payload.file_path ?? null,
            },
          };
        case ClaudeHookEventName.InstructionsLoaded:
          return {
            ...instant,
            id: await toPointSpanId(event),
            kind: AgentSpanKind.InstructionsLoaded,
            detail: {
              kind: AgentSpanKind.InstructionsLoaded,
              filePath: payload.file_path,
              memoryType: payload.memory_type,
              loadReason: payload.load_reason,
            },
          };
        case ClaudeHookEventName.Notification:
          return {
            ...instant,
            id: await toPointSpanId(event),
            kind: AgentSpanKind.Notification,
            detail: {
              kind: AgentSpanKind.Notification,
              notificationType: payload.notification_type,
            },
          };
        case ClaudeHookEventName.PostModelSwitch:
          return {
            ...instant,
            id: await toPointSpanId(event),
            kind: AgentSpanKind.ModelSwitch,
            detail: {
              kind: AgentSpanKind.ModelSwitch,
              fromModel: payload.from_model ?? null,
              toModel: payload.to_model,
            },
          };
        default:
          return null;
      }
    }),
  );
  return spans.filter((span) => span !== null);
}

function toPermissionDenials(
  context: SpanContext,
  events: readonly ProjectedHookEvent[],
): PermissionDenial[] {
  return events.flatMap((event) => {
    const { payload } = event;
    const sessionId = context.sessions.sessionIdByEventId.get(event.id);
    if (
      payload.hook_event_name !== ClaudeHookEventName.PermissionDenied ||
      sessionId === undefined
    ) {
      return [];
    }
    return [
      {
        eventId: event.id,
        sessionId,
        toolName: payload.tool_name,
        targetPaths: toTargetPaths({
          toolInput: payload.tool_input,
          cwd: payload.cwd,
        }),
        occurredAt: event.occurredAt,
        reason: payload.reason ?? null,
      },
    ];
  });
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A sub-agent's spans carry the turn that launched it and its launch span as
// parent; permission prompts are paired with their answers last.
/** Project every span a scope's hooks describe, with permission prompts paired. */
export async function projectSpans({
  scopeId,
  events,
  bodies,
  sessions,
  turns,
}: ProjectSpansInput): Promise<AgentSpanRow[]> {
  const context: SpanContext = {
    scopeId,
    bodies,
    sessions,
    turns,
    parentSpanIdBySessionId: new Map(
      sessions.rows.map((session) => [session.id, session.parentSpanId]),
    ),
  };
  const spanGroups = await Promise.all([
    projectToolCallSpans({ context, events }),
    projectSubagentSpans({ context, events }),
    projectCompactionSpans({ context, events }),
    projectTaskSpans({ context, events }),
    projectPointSpans({ context, events }),
  ]);
  return pairPermissions({
    spans: spanGroups.flat(),
    denials: toPermissionDenials(context, events),
    turns: turns.rows,
  });
}
