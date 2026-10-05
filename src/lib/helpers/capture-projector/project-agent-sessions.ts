import {
  CAPTURE_AGENT_SESSION_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { CaptureSource } from "@/lib/enums/capture";
import {
  ClaudeHookEventName,
  ClaudeSessionStartSource,
} from "@/lib/enums/harness";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import type {
  AgentSessionRow,
  ProjectedAgentSessions,
  ProjectedCaptureStream,
  ProjectedHookEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectAgentSessionsInput = {
  scopeId: string;
  streams: readonly ProjectedCaptureStream[];
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
};

type ProjectStreamSessionsInput = {
  scopeId: string;
  stream: ProjectedCaptureStream;
  providerSessionId: string;
  events: readonly ProjectedHookEvent[];
};

type ProjectSubagentSessionInput = {
  scopeId: string;
  stream: ProjectedCaptureStream;
  topSession: AgentSessionRow;
  agentId: string;
  /** The stream's events, which hold the sub-agent's own and its launch's result. */
  events: readonly ProjectedHookEvent[];
};

type StreamSessions = {
  sessions: AgentSessionRow[];
  sessionIdByEventId: [string, string][];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only the top level reports its model; a sub-agent's comes from its launch's result.
function toTopLevelModel(events: readonly ProjectedHookEvent[]): string | null {
  return events.reduce<string | null>((model, { payload }) => {
    if (payload.agent_id !== undefined) return model;
    if (payload.hook_event_name === ClaudeHookEventName.SessionStart) {
      return payload.model ?? model;
    }
    if (payload.hook_event_name === ClaudeHookEventName.PostModelSwitch) {
      return payload.to_model;
    }
    return model;
  }, null);
}

function toStartSource(
  events: readonly ProjectedHookEvent[],
): ClaudeSessionStartSource | null {
  const sessionStart = events.find(
    ({ payload }) =>
      payload.hook_event_name === ClaudeHookEventName.SessionStart &&
      payload.agent_id === undefined,
  );
  const source =
    sessionStart?.payload.hook_event_name === ClaudeHookEventName.SessionStart
      ? sessionStart.payload.source
      : undefined;
  return (
    Object.values(ClaudeSessionStartSource).find((entry) => entry === source) ??
    null
  );
}

// Until the `Agent` call's PostToolUse names the child, a sub-agent has no parent
// span or model; its id never depends on that link, so the row updates in place.
async function projectSubagentSession({
  scopeId,
  stream,
  topSession,
  agentId,
  events,
}: ProjectSubagentSessionInput): Promise<AgentSessionRow> {
  const ownEvents = events.filter(
    ({ payload }) => payload.agent_id === agentId,
  );
  const launchResult = events.find(
    ({ payload }) =>
      payload.hook_event_name === ClaudeHookEventName.PostToolUse &&
      payload.agent_result?.agentId === agentId,
  );
  const launchPayload =
    launchResult?.payload.hook_event_name === ClaudeHookEventName.PostToolUse
      ? launchResult.payload
      : null;
  const parentSpanId =
    launchResult === undefined || launchPayload === null
      ? null
      : await toToolCallSpanId({
          streamId: stream.id,
          toolUseId: launchPayload.tool_use_id ?? null,
          eventId: launchResult.id,
        });
  return {
    id: await toCaptureRowId({
      namespace: CAPTURE_AGENT_SESSION_NAMESPACE,
      parts: [stream.id, "agent", agentId],
    }),
    scopeId,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    provider: topSession.provider,
    providerSessionId: agentId,
    parentSessionId: topSession.id,
    parentSpanId,
    subagentType:
      ownEvents.find(({ payload }) => Boolean(payload.agent_type))?.payload
        .agent_type ?? null,
    startSource: null,
    model: launchPayload?.agent_result?.resolvedModel ?? null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheCreationTokens: null,
    startedAt: ownEvents[0]?.occurredAt ?? topSession.startedAt,
    endedAt: ownEvents.at(-1)?.occurredAt ?? null,
  };
}

async function projectStreamSessions({
  scopeId,
  stream,
  providerSessionId,
  events,
}: ProjectStreamSessionsInput): Promise<StreamSessions> {
  const firstEvent = events[0];
  const lastEvent = events.at(-1);
  if (stream.provider === null || !firstEvent || !lastEvent) {
    return { sessions: [], sessionIdByEventId: [] };
  }
  const topSession: AgentSessionRow = {
    id: await toCaptureRowId({
      namespace: CAPTURE_AGENT_SESSION_NAMESPACE,
      parts: [stream.id, providerSessionId],
    }),
    scopeId,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    provider: stream.provider,
    providerSessionId,
    parentSessionId: null,
    parentSpanId: null,
    subagentType: null,
    startSource: toStartSource(events),
    model: toTopLevelModel(events),
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheCreationTokens: null,
    startedAt: firstEvent.occurredAt,
    endedAt: lastEvent.occurredAt,
  };
  const agentIds = [
    ...new Set(
      events.flatMap(({ payload }) =>
        payload.agent_id === undefined ? [] : [payload.agent_id],
      ),
    ),
  ];
  const subagentSessions = await Promise.all(
    agentIds.map((agentId) =>
      projectSubagentSession({ scopeId, stream, topSession, agentId, events }),
    ),
  );
  const subagentSessionIdByAgentId = new Map(
    agentIds.map((agentId, index) => [agentId, subagentSessions[index]?.id]),
  );
  return {
    sessions: [topSession, ...subagentSessions],
    sessionIdByEventId: events.map(({ id, payload }) => [
      id,
      (payload.agent_id === undefined
        ? undefined
        : subagentSessionIdByAgentId.get(payload.agent_id)) ?? topSession.id,
    ]),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The stream's source key is the Claude session id; sub-agent hooks ride the
// parent's stream and carry their own `agent_id`, one session per id.
/** Project each `agent_hooks` stream's session and its sub-agents from its hooks. */
export async function projectAgentSessions({
  scopeId,
  streams,
  events,
}: ProjectAgentSessionsInput): Promise<ProjectedAgentSessions> {
  const projected = await Promise.all(
    streams.flatMap((stream) =>
      stream.source === CaptureSource.AgentHooks && stream.sourceKey !== null
        ? [
            projectStreamSessions({
              scopeId,
              stream,
              providerSessionId: stream.sourceKey,
              events: events.filter((event) => event.streamId === stream.id),
            }).then((streamSessions) => ({ stream, streamSessions })),
          ]
        : [],
    ),
  );
  return {
    rows: projected.flatMap(({ streamSessions }) => streamSessions.sessions),
    sessionIdByEventId: new Map(
      projected.flatMap(
        ({ streamSessions }) => streamSessions.sessionIdByEventId,
      ),
    ),
    topSessionIdByStreamId: new Map(
      projected.flatMap(({ stream, streamSessions }) =>
        streamSessions.sessions[0]
          ? [[stream.id, streamSessions.sessions[0].id]]
          : [],
      ),
    ),
  };
}
