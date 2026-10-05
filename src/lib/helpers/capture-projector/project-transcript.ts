import {
  CAPTURE_AGENT_SPAN_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
  CAPTURE_TRANSCRIPT_SYNTHETIC_MODEL,
} from "@/lib/constants/capture";
import {
  AgentSpanKind,
  AgentTurnOutcome,
  CaptureBodyField,
  CaptureEventKind,
  CaptureSource,
} from "@/lib/enums/capture";
import {
  toCaptureRowId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { readEventBody } from "@/lib/helpers/capture-projector/read-event-body";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import type { TranscriptAssistantPayload } from "@/lib/schemas";
import type {
  AgentSessionRow,
  AgentSpanRow,
  CaptureBodyContents,
  ProjectedAgentSessions,
  ProjectedAgentTurnRow,
  ProjectedAgentTurns,
  ProjectedCaptureStream,
  ProjectedTranscript,
  ProjectedTranscriptEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectTranscriptInput = {
  scopeId: string;
  streams: readonly ProjectedCaptureStream[];
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedTranscriptEvent[];
  bodies: CaptureBodyContents;
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spans: readonly AgentSpanRow[];
};

type PlaceStreamEventsInput = {
  scopeId: string;
  stream: ProjectedCaptureStream;
  /** The stream's events, in order. */
  events: readonly ProjectedTranscriptEvent[];
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spanById: ReadonlyMap<string, AgentSpanRow>;
};

type JoinPromptsInput = {
  events: readonly ProjectedTranscriptEvent[];
  /** The session's allowed turns, in order. */
  sessionTurns: readonly ProjectedAgentTurnRow[];
  promptIdByTurnId: ReadonlyMap<string, string>;
};

/** A transcript event and the session and turn it was placed in. */
type PlacedTranscriptEvent = {
  event: ProjectedTranscriptEvent;
  sessionId: string | null;
  turnId: string | null;
};

/** A placed assistant line, with its payload narrowed. */
type AssistantLine = PlacedTranscriptEvent & {
  payload: TranscriptAssistantPayload;
};

type TokenTotals = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
};

type ToTranscriptSpansInput = {
  scopeId: string;
  placed: readonly PlacedTranscriptEvent[];
  bodies: CaptureBodyContents;
  finalReplyByTurnId: ReadonlyMap<string, string | null>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toAssistantLines(
  placed: readonly PlacedTranscriptEvent[],
): AssistantLine[] {
  return placed.flatMap((entry) =>
    entry.event.payload.kind === CaptureEventKind.TranscriptAssistant
      ? [{ ...entry, payload: entry.event.payload }]
      : [],
  );
}

// Claude Code repeats a message's usage on every line of it, growing as the
// message streams, so only the last line of each message counts.
function toTokenTotals(lines: readonly AssistantLine[]): TokenTotals | null {
  const usages = [
    ...new Map(
      lines.map(({ event, payload }) => [
        payload.messageId ?? event.id,
        payload.usage,
      ]),
    ).values(),
  ].flatMap((usage) => (usage === null ? [] : [usage]));
  if (usages.length === 0) return null;
  return usages.reduce<TokenTotals>(
    (totals, usage) => ({
      inputTokens: totals.inputTokens + usage.inputTokens,
      outputTokens: totals.outputTokens + usage.outputTokens,
      cacheReadTokens: totals.cacheReadTokens + usage.cacheReadInputTokens,
      cacheCreationTokens:
        totals.cacheCreationTokens + usage.cacheCreationInputTokens,
    }),
    {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    },
  );
}

function toLastModel(lines: readonly AssistantLine[]): string | null {
  return (
    lines.findLast(
      ({ payload }) =>
        payload.model !== null &&
        payload.model !== CAPTURE_TRANSCRIPT_SYNTHETIC_MODEL,
    )?.payload.model ?? null
  );
}

// Every user line of a turn carries its promptId, interrupts and tool results
// included, so turns pair with distinct ids rather than with prompt lines.
function joinPrompts({
  events,
  sessionTurns,
  promptIdByTurnId,
}: JoinPromptsInput): ReadonlyMap<string, string> {
  const promptIds = [
    ...new Set(
      events.flatMap(({ payload }) =>
        payload.agentId === null &&
        (payload.kind === CaptureEventKind.TranscriptUserPrompt ||
          payload.kind === CaptureEventKind.TranscriptToolResults) &&
        payload.promptId !== null
          ? [payload.promptId]
          : [],
      ),
    ),
  ];
  const turnIdByPromptId = new Map(
    sessionTurns.flatMap((turn) => {
      const promptId = promptIdByTurnId.get(turn.id);
      return promptId === undefined ? [] : [[promptId, turn.id] as const];
    }),
  );
  // Whether the hook's prompt_id is the transcript's promptId is unconfirmed, so
  // any match trusts the ids and none falls back to pairing by position.
  const isIdJoin = promptIds.some((promptId) => turnIdByPromptId.has(promptId));
  return new Map(
    promptIds.flatMap((promptId, index) => {
      const turnId = isIdJoin
        ? turnIdByPromptId.get(promptId)
        : sessionTurns[index]?.id;
      return turnId === undefined ? [] : [[promptId, turnId] as const];
    }),
  );
}

// A line takes the turn of its tool call's span, then of its prompt, then of a
// line in the same message, then of its nearest placed ancestor, and only then
// of the turn open at its time.
async function placeStreamEvents({
  scopeId,
  stream,
  events,
  sessions,
  turns,
  spanById,
}: PlaceStreamEventsInput): Promise<PlacedTranscriptEvent[]> {
  const hookStreamId = await toCaptureStreamId({
    scopeId,
    source: CaptureSource.AgentHooks,
    sourceKey: stream.sourceKey,
  });
  const topSessionId = sessions.topSessionIdByStreamId.get(hookStreamId);
  if (topSessionId === undefined) {
    return events.map((event) => ({ event, sessionId: null, turnId: null }));
  }
  const subagentSessionByAgentId = new Map(
    sessions.rows.flatMap((session) =>
      session.parentSessionId === topSessionId
        ? [[session.providerSessionId, session] as const]
        : [],
    ),
  );
  const sessionTurns = turns.rows
    .filter(
      (turn) =>
        turn.sessionId === topSessionId &&
        turn.outcome !== AgentTurnOutcome.Blocked,
    )
    .toSorted((left, right) => left.ordinal - right.ordinal);
  const promptTurnIdByPromptId = joinPrompts({
    events,
    sessionTurns,
    promptIdByTurnId: turns.promptIdByTurnId,
  });

  const toolSpanTurnIds = await Promise.all(
    events.map(async ({ payload }) => {
      const toolUseIds =
        payload.kind === CaptureEventKind.TranscriptAssistant
          ? payload.toolUses.map(({ toolUseId }) => toolUseId)
          : payload.kind === CaptureEventKind.TranscriptToolResults
            ? payload.results.map(({ toolUseId }) => toolUseId)
            : [];
      const spanIds = await Promise.all(
        toolUseIds.map((toolUseId) =>
          // A known tool-use id keys the span alone, so no event id is needed.
          toToolCallSpanId({ streamId: hookStreamId, toolUseId, eventId: "" }),
        ),
      );
      return (
        spanIds
          .map((spanId) => spanById.get(spanId)?.turnId ?? null)
          .find((turnId) => turnId !== null) ?? null
      );
    }),
  );
  const directTurnIdByEventId = new Map(
    events.map(({ id, payload }, index) => {
      const promptId =
        payload.kind === CaptureEventKind.TranscriptUserPrompt ||
        payload.kind === CaptureEventKind.TranscriptToolResults
          ? payload.promptId
          : null;
      return [
        id,
        toolSpanTurnIds[index] ??
          (promptId === null
            ? undefined
            : promptTurnIdByPromptId.get(promptId)) ??
          null,
      ] as const;
    }),
  );
  const messageTurnIdByMessageId = new Map(
    events.flatMap(({ id, payload }) => {
      const turnId = directTurnIdByEventId.get(id) ?? null;
      return payload.kind === CaptureEventKind.TranscriptAssistant &&
        payload.messageId !== null &&
        turnId !== null
        ? [[payload.messageId, turnId] as const]
        : [];
    }),
  );
  const toOwnTurnId = ({
    id,
    payload,
  }: ProjectedTranscriptEvent): string | null =>
    directTurnIdByEventId.get(id) ??
    (payload.kind === CaptureEventKind.TranscriptAssistant &&
    payload.messageId !== null
      ? messageTurnIdByMessageId.get(payload.messageId)
      : undefined) ??
    null;

  const eventBySeq = new Map(events.map((event) => [event.seq, event]));
  const ancestorTurnIdBySeq = new Map<string, string | null>();
  const toAncestorTurnId = (event: ProjectedTranscriptEvent): string | null => {
    const visited = new Set<string>();
    let cursor: ProjectedTranscriptEvent | undefined = event;
    let found: string | null = null;
    while (cursor !== undefined && !visited.has(cursor.seq)) {
      const cached = ancestorTurnIdBySeq.get(cursor.seq);
      if (cached !== undefined) {
        found = cached;
        break;
      }
      visited.add(cursor.seq);
      found = toOwnTurnId(cursor);
      if (found !== null) break;
      const parentUuid: string | null = cursor.payload.parentUuid;
      cursor = parentUuid === null ? undefined : eventBySeq.get(parentUuid);
    }
    for (const seq of visited) ancestorTurnIdBySeq.set(seq, found);
    return found;
  };

  return events.map((event) => {
    const { agentId } = event.payload;
    const subagentSession =
      agentId === null ? undefined : subagentSessionByAgentId.get(agentId);
    const launchTurnId =
      subagentSession?.parentSpanId === null ||
      subagentSession?.parentSpanId === undefined
        ? null
        : (spanById.get(subagentSession.parentSpanId)?.turnId ?? null);
    const occurredMs = event.occurredAt.getTime();
    const openTurnId =
      sessionTurns.findLast(
        (turn) =>
          turn.startedAt.getTime() <= occurredMs &&
          (turn.endedAt === null || turn.endedAt.getTime() >= occurredMs),
      )?.id ?? null;
    return {
      event,
      sessionId:
        agentId === null ? topSessionId : (subagentSession?.id ?? null),
      turnId: toAncestorTurnId(event) ?? launchTurnId ?? openTurnId,
    };
  });
}

// The closing reply is already the turn's final reply, so only the replies
// between tool calls become spans.
async function toTranscriptSpans({
  scopeId,
  placed,
  bodies,
  finalReplyByTurnId,
}: ToTranscriptSpansInput): Promise<AgentSpanRow[]> {
  const spans = await Promise.all(
    placed.map(async ({ event, sessionId, turnId }) => {
      if (sessionId === null) return null;
      const { payload } = event;
      const base = {
        id: await toCaptureRowId({
          namespace: CAPTURE_AGENT_SPAN_NAMESPACE,
          parts: [event.id],
        }),
        scopeId,
        projectorVersion: CAPTURE_PROJECTOR_VERSION,
        turnId,
        sessionId,
        parentSpanId: null,
        toolName: null,
        toolUseId: null,
        targetPaths: [],
        outcome: null,
        verificationCategory: null,
        startedAt: event.occurredAt,
        endedAt: event.occurredAt,
      };
      if (payload.kind === CaptureEventKind.TranscriptApiError) {
        return {
          ...base,
          kind: AgentSpanKind.ApiError,
          detail: {
            kind: AgentSpanKind.ApiError,
            status: payload.status,
            connectionCode: payload.connectionCode,
            retryAttempt: payload.retryAttempt,
            maxRetries: payload.maxRetries,
            isFinal: payload.isFinal,
          },
        } satisfies AgentSpanRow;
      }
      const textSha256 = event.bodyRefs[CaptureBodyField.AssistantMessage];
      if (
        payload.kind !== CaptureEventKind.TranscriptAssistant ||
        textSha256 === undefined
      ) {
        return null;
      }
      const isFinalReply =
        payload.agentId === null &&
        turnId !== null &&
        finalReplyByTurnId.get(turnId) ===
          readEventBody({
            event,
            field: CaptureBodyField.AssistantMessage,
            bodies,
          });
      if (isFinalReply) return null;
      return {
        ...base,
        kind: AgentSpanKind.AssistantMessage,
        detail: {
          kind: AgentSpanKind.AssistantMessage,
          textSha256,
          messageId: payload.messageId,
        },
      } satisfies AgentSpanRow;
    }),
  );
  return spans.flatMap((span) => (span === null ? [] : [span]));
}

// The compaction hooks open the span; the transcript's boundary line adds the
// context size before it, matched by time within the session.
function mergeCompactionTokens(
  spans: readonly AgentSpanRow[],
  placed: readonly PlacedTranscriptEvent[],
): AgentSpanRow[] {
  const boundaries = placed.flatMap(({ event, sessionId }) =>
    event.payload.kind === CaptureEventKind.TranscriptCompaction &&
    sessionId !== null
      ? [{ sessionId, occurredAt: event.occurredAt, payload: event.payload }]
      : [],
  );
  return spans.map((span) => {
    if (span.detail.kind !== AgentSpanKind.Compaction) return span;
    const startedMs = span.startedAt.getTime();
    const nearest = boundaries
      .filter(({ sessionId }) => sessionId === span.sessionId)
      .toSorted(
        (left, right) =>
          Math.abs(left.occurredAt.getTime() - startedMs) -
          Math.abs(right.occurredAt.getTime() - startedMs),
      )[0];
    if (nearest === undefined) return span;
    return {
      ...span,
      detail: { ...span.detail, preTokens: nearest.payload.preTokens },
    };
  });
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Transcript streams share their hook stream's source key, the Claude session
// id; a sub-agent's lines ride the parent's stream and carry its agent id.
/** Fold each session's transcript into its turns, sessions and spans: tokens, model, replies and API errors. */
export async function projectTranscript({
  scopeId,
  streams,
  events,
  bodies,
  sessions,
  turns,
  spans,
}: ProjectTranscriptInput): Promise<ProjectedTranscript> {
  const spanById = new Map(spans.map((span) => [span.id, span]));
  const placedByStream = await Promise.all(
    streams.flatMap((stream) =>
      stream.source === CaptureSource.AgentTranscript &&
      stream.sourceKey !== null
        ? [
            placeStreamEvents({
              scopeId,
              stream,
              events: events.filter((event) => event.streamId === stream.id),
              sessions,
              turns,
              spanById,
            }).then((placed) => ({ streamId: stream.id, placed })),
          ]
        : [],
    ),
  );
  const placed = placedByStream.flatMap((stream) => stream.placed);
  const assistantLines = toAssistantLines(placed);
  const linesByTurnId = Map.groupBy(
    assistantLines.filter(({ payload }) => payload.agentId === null),
    ({ turnId }) => turnId,
  );
  const linesBySessionId = Map.groupBy(
    assistantLines,
    ({ sessionId }) => sessionId,
  );

  return {
    sessions: sessions.rows.map((session): AgentSessionRow => {
      const lines = linesBySessionId.get(session.id) ?? [];
      const totals = toTokenTotals(lines);
      return {
        ...session,
        model: session.model ?? toLastModel(lines),
        inputTokens: totals?.inputTokens ?? session.inputTokens,
        outputTokens: totals?.outputTokens ?? session.outputTokens,
        cacheReadTokens: totals?.cacheReadTokens ?? session.cacheReadTokens,
        cacheCreationTokens:
          totals?.cacheCreationTokens ?? session.cacheCreationTokens,
      };
    }),
    turns: turns.rows.map((turn): ProjectedAgentTurnRow => {
      const lines = linesByTurnId.get(turn.id) ?? [];
      if (lines.length === 0) return turn;
      const totals = toTokenTotals(lines);
      return {
        ...turn,
        model: toLastModel(lines),
        inputTokens: totals?.inputTokens ?? null,
        outputTokens: totals?.outputTokens ?? null,
        cacheReadTokens: totals?.cacheReadTokens ?? null,
        cacheCreationTokens: totals?.cacheCreationTokens ?? null,
        thinkingBlockCount: lines.reduce(
          (sum, { payload }) => sum + payload.thinkingBlockCount,
          0,
        ),
        thinkingChars: lines.reduce(
          (sum, { payload }) => sum + payload.thinkingChars,
          0,
        ),
      };
    }),
    spans: [
      ...mergeCompactionTokens(spans, placed),
      ...(await toTranscriptSpans({
        scopeId,
        placed,
        bodies,
        finalReplyByTurnId: new Map(
          turns.rows.map((turn) => [turn.id, turn.finalReply]),
        ),
      })),
    ],
    unmatchedCountByStreamId: Object.fromEntries(
      placedByStream.map(({ streamId, placed: streamPlaced }) => [
        streamId,
        streamPlaced.filter(({ turnId }) => turnId === null).length,
      ]),
    ),
  };
}
