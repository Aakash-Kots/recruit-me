import {
  CAPTURE_AGENT_TURN_NAMESPACE,
  CAPTURE_MESSAGE_TEXT_MAX_CHARS,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { HARNESS_CLAUDE_EXIT_PLAN_MODE_TOOL_NAME } from "@/lib/constants/harness";
import { AgentTurnOutcome, CaptureBodyField } from "@/lib/enums/capture";
import {
  ClaudeHookEventName,
  ClaudePermissionMode,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { readEventBody } from "@/lib/helpers/capture-projector/read-event-body";
import type {
  CaptureBodyContents,
  ProjectedAgentSessions,
  ProjectedAgentTurnRow,
  ProjectedAgentTurns,
  ProjectedHookEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectTurnsInput = {
  scopeId: string;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  bodies: CaptureBodyContents;
  sessions: ProjectedAgentSessions;
};

// A turn as the walk over its session builds it, before its id and the facts
// read from the events assigned to it.
type TurnDraft = {
  promptEventId: string;
  streamId: string;
  sessionId: string;
  promptId: string | null;
  promptText: string;
  promptChars: number;
  promptTruncated: boolean;
  permissionMode: ClaudePermissionMode | null;
  startedAt: Date;
  outcome: AgentTurnOutcome;
  failureKind: ClaudeStopFailureKind | null;
  endedAt: Date | null;
  finalReply: string | null;
};

type ToTurnDraftsInput = {
  sessionId: string;
  /** The stream's top-level hooks, in order. */
  events: readonly ProjectedHookEvent[];
  bodies: CaptureBodyContents;
};

type IdentifiedTurnDraft = TurnDraft & {
  id: string;
};

type FindTurnInput = {
  event: ProjectedHookEvent;
  turnByPromptKey: ReadonlyMap<string, IdentifiedTurnDraft>;
  turnsByStreamId: ReadonlyMap<string, IdentifiedTurnDraft[]>;
};

type CloseTurnInput = {
  draft: TurnDraft;
  outcome: AgentTurnOutcome;
  endedAt: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function closeTurn({ draft, outcome, endedAt }: CloseTurnInput): TurnDraft {
  return { ...draft, outcome, endedAt };
}

function toFailureKind(error: string | undefined): ClaudeStopFailureKind {
  return (
    Object.values(ClaudeStopFailureKind).find((entry) => entry === error) ??
    ClaudeStopFailureKind.Other
  );
}

// A blocked prompt never reached the agent, so it is a turn of its own that
// leaves the open one running; the allowed resend is a second, ordinary turn.
function toTurnDrafts({
  sessionId,
  events,
  bodies,
}: ToTurnDraftsInput): TurnDraft[] {
  const closed: TurnDraft[] = [];
  let open: TurnDraft | null = null;
  for (const event of events) {
    const { payload } = event;
    switch (payload.hook_event_name) {
      case ClaudeHookEventName.UserPromptSubmit: {
        const opened: TurnDraft = {
          promptEventId: event.id,
          streamId: event.streamId,
          sessionId,
          promptId: payload.prompt_id ?? null,
          promptText:
            readEventBody({ event, field: CaptureBodyField.Prompt, bodies }) ??
            "",
          promptChars: payload.prompt_char_count,
          promptTruncated: payload.prompt_truncated,
          permissionMode:
            Object.values(ClaudePermissionMode).find(
              (entry) => entry === payload.permission_mode,
            ) ?? null,
          startedAt: event.occurredAt,
          outcome: AgentTurnOutcome.Open,
          failureKind: null,
          endedAt: null,
          finalReply: null,
        };
        if (payload.blocked) {
          closed.push(
            closeTurn({
              draft: opened,
              outcome: AgentTurnOutcome.Blocked,
              endedAt: event.occurredAt,
            }),
          );
          break;
        }
        if (open) {
          closed.push(
            closeTurn({
              draft: open,
              outcome: AgentTurnOutcome.Interrupted,
              endedAt: event.occurredAt,
            }),
          );
        }
        open = opened;
        break;
      }
      case ClaudeHookEventName.Stop:
      case ClaudeHookEventName.StopFailure: {
        // A Stop naming another prompt answers one this walk never opened.
        if (
          !open ||
          (open.promptId !== null &&
            payload.prompt_id !== undefined &&
            open.promptId !== payload.prompt_id)
        ) {
          break;
        }
        const isFailure =
          payload.hook_event_name === ClaudeHookEventName.StopFailure;
        closed.push({
          ...open,
          outcome: isFailure
            ? AgentTurnOutcome.Failed
            : AgentTurnOutcome.Completed,
          failureKind: isFailure
            ? toFailureKind(payload.error ?? payload.error_type)
            : null,
          endedAt: event.occurredAt,
          finalReply: readEventBody({
            event,
            field: CaptureBodyField.AssistantMessage,
            bodies,
          }),
        });
        open = null;
        break;
      }
      case ClaudeHookEventName.SessionEnd: {
        if (!open) break;
        closed.push(
          closeTurn({
            draft: open,
            outcome: AgentTurnOutcome.Interrupted,
            endedAt: event.occurredAt,
          }),
        );
        open = null;
        break;
      }
    }
  }
  return open ? [...closed, open] : closed;
}

// Sub-agent hooks carry their parent's `prompt_id`, so the id finds the turn
// that launched them; a hook without one falls in the turn open at its time.
function findTurn({
  event,
  turnByPromptKey,
  turnsByStreamId,
}: FindTurnInput): IdentifiedTurnDraft | undefined {
  const { prompt_id: promptId } = event.payload;
  const byPrompt =
    promptId === undefined
      ? undefined
      : turnByPromptKey.get(`${event.streamId}|${promptId}`);
  if (byPrompt) return byPrompt;
  const occurredMs = event.occurredAt.getTime();
  return (turnsByStreamId.get(event.streamId) ?? []).findLast(
    (turn) =>
      turn.startedAt.getTime() <= occurredMs &&
      (turn.endedAt === null || turn.endedAt.getTime() >= occurredMs),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A turn closes at its Stop or StopFailure, the next allowed prompt or SessionEnd;
// an interrupt anywhere in it, a sub-agent's included, marks it interrupted.
/** Project every top-level session's turns, and the turn each hook happened in. */
export async function projectTurns({
  scopeId,
  events,
  bodies,
  sessions,
}: ProjectTurnsInput): Promise<ProjectedAgentTurns> {
  const { topSessionIdByStreamId, sessionIdByEventId } = sessions;
  const drafts = [...topSessionIdByStreamId].flatMap(([streamId, sessionId]) =>
    toTurnDrafts({
      sessionId,
      events: events.filter(
        (event) =>
          event.streamId === streamId && event.payload.agent_id === undefined,
      ),
      bodies,
    }),
  );
  const turns: IdentifiedTurnDraft[] = await Promise.all(
    drafts.map(async (draft) => ({
      ...draft,
      id: await toCaptureRowId({
        namespace: CAPTURE_AGENT_TURN_NAMESPACE,
        parts: [draft.promptEventId],
      }),
    })),
  );
  const allowedTurns = turns
    .filter((turn) => turn.outcome !== AgentTurnOutcome.Blocked)
    .sort(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    );
  const turnByPromptKey = new Map(
    allowedTurns
      .toReversed()
      .flatMap((turn) =>
        turn.promptId === null
          ? []
          : [[`${turn.streamId}|${turn.promptId}`, turn] as const],
      ),
  );
  const turnsByStreamId = Map.groupBy(allowedTurns, (turn) => turn.streamId);
  const turnByPromptEventId = new Map(
    turns.map((turn) => [turn.promptEventId, turn]),
  );
  const assigned = events.flatMap((event) => {
    if (!sessionIdByEventId.has(event.id)) return [];
    const turn =
      turnByPromptEventId.get(event.id) ??
      findTurn({ event, turnByPromptKey, turnsByStreamId });
    return turn ? [{ event, turn }] : [];
  });
  const eventsByTurnId = Map.groupBy(assigned, ({ turn }) => turn.id);

  const rows = turns.map((turn): ProjectedAgentTurnRow => {
    const turnEvents = (eventsByTurnId.get(turn.id) ?? []).map(
      ({ event }) => event,
    );
    const interrupt = turnEvents.find(
      ({ payload }) =>
        payload.hook_event_name === ClaudeHookEventName.PostToolUseFailure &&
        payload.is_interrupt === true,
    );
    const isInterrupted =
      interrupt !== undefined &&
      turn.outcome !== AgentTurnOutcome.Failed &&
      turn.outcome !== AgentTurnOutcome.Blocked;
    const expansion = turnEvents.find(
      ({ payload }) =>
        payload.hook_event_name === ClaudeHookEventName.UserPromptExpansion &&
        payload.agent_id === undefined,
    );
    const planText =
      turnEvents
        .map((event) =>
          event.payload.hook_event_name === ClaudeHookEventName.PostToolUse &&
          event.payload.agent_id === undefined &&
          event.payload.tool_name === HARNESS_CLAUDE_EXIT_PLAN_MODE_TOOL_NAME
            ? readEventBody({ event, field: CaptureBodyField.Plan, bodies })
            : null,
        )
        .findLast((plan) => plan !== null) ?? null;
    return {
      id: turn.id,
      scopeId,
      projectorVersion: CAPTURE_PROJECTOR_VERSION,
      sessionId: turn.sessionId,
      ordinal: 0,
      promptText: turn.promptText,
      promptChars: turn.promptChars,
      promptTruncated: turn.promptTruncated,
      expandedCommand:
        expansion?.payload.hook_event_name ===
        ClaudeHookEventName.UserPromptExpansion
          ? expansion.payload.command_name
          : null,
      permissionMode: turn.permissionMode,
      outcome: isInterrupted ? AgentTurnOutcome.Interrupted : turn.outcome,
      failureKind: turn.failureKind,
      startedAt: turn.startedAt,
      endedAt: isInterrupted
        ? (turn.endedAt ?? interrupt.occurredAt)
        : turn.endedAt,
      finalReply: turn.finalReply,
      finalReplyTruncated:
        (turn.finalReply?.length ?? 0) >= CAPTURE_MESSAGE_TEXT_MAX_CHARS,
      planText,
      planTruncated: (planText?.length ?? 0) >= CAPTURE_MESSAGE_TEXT_MAX_CHARS,
      model: null,
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      cacheCreationTokens: null,
      thinkingBlockCount: null,
      thinkingChars: null,
    };
  });

  const ordinalById = new Map(
    [...Map.groupBy(rows, (row) => row.sessionId).values()].flatMap(
      (sessionTurns) =>
        sessionTurns
          .toSorted(
            (left, right) =>
              left.startedAt.getTime() - right.startedAt.getTime() ||
              (left.id < right.id ? -1 : 1),
          )
          .map((row, index) => [row.id, index + 1] as const),
    ),
  );
  return {
    rows: rows.map((row) => ({
      ...row,
      ordinal: ordinalById.get(row.id) ?? 0,
    })),
    turnIdByEventId: new Map(
      assigned.map(({ event, turn }) => [event.id, turn.id]),
    ),
    promptIdByTurnId: new Map(
      turns.flatMap((turn) =>
        turn.promptId === null ? [] : [[turn.id, turn.promptId] as const],
      ),
    ),
  };
}
