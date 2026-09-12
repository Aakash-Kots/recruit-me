import { isAbsolute, relative } from "node:path";
import {
  WORKBENCH_AGENT_IDLE_DISPOSE_MS,
  WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS,
  WORKBENCH_FILE_PATH_MAX_CHARS,
  WORKBENCH_MAX_RUNNING_TURNS,
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_TELEMETRY_MAX_DURATION_MS,
} from "@/lib/constants/workbench";
import {
  AgentCredentialStatus,
  AgentMessageRole,
  AgentProviderKind,
  AgentServerFrameKind,
  AgentSessionStatus,
  AgentStreamEventKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchErrorCode,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import type {
  AgentSessionBootstrap,
  AgentStreamEvent,
  AgentTranscriptEntry,
  ToolUseDetail,
  WorkbenchServerFrame,
  WorkbenchWorktree,
} from "@/lib/schemas";
import type { SessionEventDraft, WorkbenchChannelRef } from "@/lib/types/workbench";
import type { CredentialStore } from "../agent-credential/credential-store.ts";
import type { HonoClient } from "../hono-client/hono-client.ts";
import type { TelemetryForwarder } from "../telemetry/telemetry-forwarder.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";
import type {
  AgentProvider,
  AgentSessionHandle,
} from "./agent-provider.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateAgentSessionSupervisorInput = {
  broadcaster: Broadcaster;
  client: HonoClient;
  forwarder: TelemetryForwarder;
  credentialStore: CredentialStore;
  provider: AgentProvider;
};

/** What the router hands the supervisor when a browser attaches an agent channel. */
export type AgentAttachInput = {
  socket: WorkbenchSocket;
  agentSessionId: string;
  requestId: string;
  claimDriver: boolean;
};

/** A driver's prompt for one session, already parsed off the wire. */
export type AgentPromptInput = {
  socket: WorkbenchSocket;
  agentSessionId: string;
  requestId: string;
  text: string;
  composeMs: number;
  pastedCharCount: number;
};

/** A driver's interrupt or close command for one session. */
export type AgentCommandInput = {
  socket: WorkbenchSocket;
  agentSessionId: string;
  requestId: string;
};

/** The supervisor the agent channel and router drive; it owns every live session. */
export type AgentSessionSupervisor = {
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** Tear down every session of a removed worktree, killing any in-flight turn. */
  disposeWorktree: (worktreeId: string) => void;
  handleAttach: (input: AgentAttachInput) => void;
  submitPrompt: (input: AgentPromptInput) => void;
  interruptTurn: (input: AgentCommandInput) => void;
  closeSession: (input: AgentCommandInput) => void;
  /** How many sessions have a turn executing right now, for the heartbeat. */
  readRunningTurns: () => number;
  /** Whether any session in one worktree has a turn running, for change attribution. */
  hasRunningTurnInWorktree: (worktreeId: string) => boolean;
};

// The finalized shape of a turn's result, whatever produced it: a provider
// `turn_result`, an interrupt, a crash, or a revoked credential.
type TurnResolution = {
  outcome: AgentTurnOutcome;
  errorKind: AgentTurnErrorKind | null;
  durationMs: number;
  msToFirstToken: number | null;
  inputTokens: number;
  outputTokens: number;
  reportedCostNanoUsd: number | null;
};

// The assistant text block currently streaming: its ordinal is allocated on the
// first delta and reused by every delta and the final message for the same row.
type OpenText = { ordinal: number; text: string };

// One in-flight tool call, kept from its `tool_use` until its `tool_result` so
// the result can be timed on the daemon clock and attributed a worktree path.
type OpenTool = {
  toolName: string;
  toolKind: WorkbenchToolKind;
  path: string | null;
  startedAtMs: number;
};

type SupervisedTurn = {
  requestId: string;
  promptOrdinal: number;
  text: string;
  startedAtMs: number;
  turnStartedAtIso: string;
  firstTokenAtMs: number | null;
  toolUseCount: number;
  openText: OpenText | null;
  openTools: Map<string, OpenTool>;
  interruptTimer: ReturnType<typeof setTimeout> | null;
};

type SupervisedSession = {
  id: string;
  worktreeId: string;
  providerSessionId: string | null;
  nextOrdinal: number;
  handle: AgentSessionHandle | null;
  // Bumped on every spawn and dispose so a consume loop left over from a prior
  // process ignores the messages that outlive the handle it was started for.
  consumeGeneration: number;
  driverSocket: WorkbenchSocket | null;
  activeTurn: SupervisedTurn | null;
  turnRunning: boolean;
  turnCount: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Every duration the daemon reports is a wall-clock delta, clamped to the same
// bound the session-event schema enforces so one stalled turn cannot be rejected.
function clampDuration(ms: number): number {
  return Math.min(Math.max(0, Math.round(ms)), WORKBENCH_TELEMETRY_MAX_DURATION_MS);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

function detailPath(detail: ToolUseDetail): string | null {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
    case WorkbenchToolKind.FileWrite:
    case WorkbenchToolKind.FileRead:
    case WorkbenchToolKind.Search:
      return detail.path;
    default:
      return null;
  }
}

// A tool path is only reported when it names a file inside the worktree; anything
// absolute, escaping, or over-long becomes null rather than a rejected event.
function toWorktreeRelativePath(
  worktreePath: string | undefined,
  detail: ToolUseDetail,
): string | null {
  const raw = detailPath(detail);
  if (raw === null || worktreePath === undefined) return null;
  const rel = relative(worktreePath, raw);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return null;
  if (rel.length > WORKBENCH_FILE_PATH_MAX_CHARS) return null;
  return rel;
}

// /////////////////////////////////////////////
/* Supervisor */
// /////////////////////////////////////////////

// One Claude process per session, spawned on the first prompt and disposed when
// idle; the durable transcript position (`nextOrdinal`) lives here, not in the
// per-process mapper, so it survives every respawn and resume.
/** Create the owner of every agent session in one sandbox. */
export function createAgentSessionSupervisor({
  broadcaster,
  client,
  forwarder,
  credentialStore,
  provider,
}: CreateAgentSessionSupervisorInput): AgentSessionSupervisor {
  const sessions = new Map<string, SupervisedSession>();
  const worktreesById = new Map<string, WorkbenchWorktree>();
  // Session ids waiting for one of the sandbox's running-turn slots, oldest first.
  const waitingQueue: string[] = [];
  // Set once when a turn proves the shared credential invalid; reset when a fresh
  // token connects, so the teardown runs exactly once per revoked token.
  let credentialInvalid = false;
  let invalidatedToken: string | null = null;

  // /////////////////////////////////////////////
  /* Publishing */
  // /////////////////////////////////////////////

  function toAgentRef(agentSessionId: string): WorkbenchChannelRef {
    return { channel: WorkbenchChannel.Agent, channelId: agentSessionId };
  }

  // The seven stream kinds share their payload shape with the agent frame arm, so
  // a re-stamped stream event is spread straight into the frame it travels as.
  function publishStream(agentSessionId: string, event: AgentStreamEvent): void {
    broadcaster.publish(
      toAgentRef(agentSessionId),
      (seq) =>
        ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Agent,
          channelId: agentSessionId,
          seq,
          ...event,
        }) as WorkbenchServerFrame,
    );
  }

  function publishPromptAccepted(
    session: SupervisedSession,
    ordinal: number,
    text: string,
    requestId: string,
  ): void {
    broadcaster.publish(toAgentRef(session.id), (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: session.id,
      seq,
      kind: AgentServerFrameKind.PromptAccepted,
      payload: { ordinal, text, requestId },
    }));
  }

  function publishTurnState(
    session: SupervisedSession,
    status: AgentSessionStatus,
    queuePosition: number | null,
    turnStartedAt: string | null,
  ): void {
    broadcaster.publish(toAgentRef(session.id), (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: session.id,
      seq,
      kind: AgentServerFrameKind.TurnState,
      payload: { status, queuePosition, turnStartedAt },
    }));
  }

  function sendDriverChanged(
    socket: WorkbenchSocket,
    agentSessionId: string,
    isDriver: boolean,
  ): void {
    broadcaster.publishTo(socket, toAgentRef(agentSessionId), (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: agentSessionId,
      seq,
      kind: AgentServerFrameKind.DriverChanged,
      payload: { isDriver },
    }));
  }

  function publishError(
    requestId: string | null,
    code: string,
    message: string,
  ): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Error,
      payload: { requestId, code, message },
    }));
  }

  function publishCredentialInvalid(): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.AgentCredentialChanged,
      payload: { status: AgentCredentialStatus.Invalid, tokenHint: null },
    }));
  }

  function persist(
    session: SupervisedSession,
    ordinal: number,
    role: AgentMessageRole,
    entry: AgentTranscriptEntry,
  ): void {
    forwarder.trackTranscript({
      agentSessionId: session.id,
      ordinal,
      role,
      occurredAt: new Date().toISOString(),
      entry,
    });
  }

  function track(draft: SessionEventDraft): void {
    forwarder.track(draft);
  }

  // /////////////////////////////////////////////
  /* Registration */
  // /////////////////////////////////////////////

  function createSessionRecord(
    bootstrap: AgentSessionBootstrap,
  ): SupervisedSession {
    return {
      id: bootstrap.id,
      worktreeId: bootstrap.worktreeId,
      providerSessionId: bootstrap.providerSessionId,
      nextOrdinal: bootstrap.nextOrdinal,
      handle: null,
      consumeGeneration: 0,
      driverSocket: null,
      activeTurn: null,
      turnRunning: false,
      turnCount: 0,
      idleTimer: null,
    };
  }

  // The session's identity comes only from `/bootstrap`, never the client, so a
  // browser can never conjure a session or seed its resume id or ordinal base.
  async function ensureRegistered(
    agentSessionId: string,
  ): Promise<SupervisedSession | null> {
    const existing = sessions.get(agentSessionId);
    if (existing !== undefined) return existing;

    let found: AgentSessionBootstrap | undefined;
    try {
      const bootstrap = await client.readBootstrap();
      found = bootstrap.agentSessions.find((s) => s.id === agentSessionId);
    } catch (error) {
      console.error("[agent] bootstrap fetch failed", error);
      return null;
    }
    if (found === undefined) return null;

    const raced = sessions.get(agentSessionId);
    if (raced !== undefined) return raced;

    const session = createSessionRecord(found);
    sessions.set(agentSessionId, session);
    return session;
  }

  // /////////////////////////////////////////////
  /* Credential */
  // /////////////////////////////////////////////

  function readActiveToken(): string | null {
    const token = credentialStore.get();
    if (token === null) return null;
    if (credentialInvalid && token !== invalidatedToken) {
      credentialInvalid = false;
      invalidatedToken = null;
    }
    return credentialInvalid ? null : token;
  }

  // Runs once per revoked token: flag it at rest, drop the live copy, end every
  // session's in-flight and queued work, and cue 05's reconnect on the control
  // channel. Prompts fail `AGENT_CREDENTIAL_MISSING` until a new token connects.
  function handleAuthFailure(): void {
    if (credentialInvalid) return;
    credentialInvalid = true;
    invalidatedToken = credentialStore.get();

    void client
      .markAgentCredentialInvalid({ provider: AgentProviderKind.ClaudeCode })
      .catch((error: unknown) => {
        console.error("[agent] mark credential invalid failed", error);
      });
    credentialStore.clear();
    publishCredentialInvalid();

    for (const session of sessions.values()) {
      if (session.activeTurn !== null) {
        removeFromWaiting(session.id);
        resolveTurn(session, {
          outcome: AgentTurnOutcome.Failed,
          errorKind: AgentTurnErrorKind.CredentialInvalid,
          durationMs: turnDurationMs(session),
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
        });
      }
      disposeHandle(session);
    }
    waitingQueue.length = 0;
  }

  // /////////////////////////////////////////////
  /* Process lifecycle */
  // /////////////////////////////////////////////

  function spawnSession(session: SupervisedSession): boolean {
    const token = readActiveToken();
    const worktree = worktreesById.get(session.worktreeId);
    if (token === null || worktree === undefined) return false;

    const resumed = session.providerSessionId !== null;
    const handle = provider.startSession({
      cwd: worktree.path,
      providerSessionId: session.providerSessionId,
      credentialToken: token,
    });
    session.handle = handle;
    session.consumeGeneration += 1;
    const generation = session.consumeGeneration;
    void runConsumeLoop(session, handle, generation);

    track({
      kind: AssessmentSessionEventKind.AgentSessionStarted,
      worktreeId: session.worktreeId,
      agentSessionId: session.id,
      payload: { provider: AgentProviderKind.ClaudeCode, resumed },
    });
    return true;
  }

  function disposeHandle(session: SupervisedSession): void {
    cancelIdleTimer(session);
    if (session.handle === null) return;
    const handle = session.handle;
    session.handle = null;
    session.consumeGeneration += 1;
    session.turnRunning = false;
    void handle.dispose().catch(() => {});
  }

  async function runConsumeLoop(
    session: SupervisedSession,
    handle: AgentSessionHandle,
    generation: number,
  ): Promise<void> {
    try {
      for await (const event of handle.events()) {
        if (session.consumeGeneration !== generation) return;
        handleStreamEvent(session, event);
      }
    } catch (error) {
      if (session.consumeGeneration !== generation) return;
      publishStream(session.id, {
        kind: AgentStreamEventKind.AgentError,
        payload: {
          errorKind: AgentTurnErrorKind.ProviderCrashed,
          message: describeError(error),
        },
      });
    }
    if (session.consumeGeneration !== generation) return;
    onProcessGone(session);
  }

  // The generator ended, so the process is gone. A turn still open here never got
  // its synthesized result (a spawn that failed before the first message), so it
  // is failed now; the handle drops to registered and the next prompt resumes it.
  function onProcessGone(session: SupervisedSession): void {
    if (session.activeTurn !== null) {
      resolveTurn(session, {
        outcome: AgentTurnOutcome.Failed,
        errorKind: AgentTurnErrorKind.ProviderCrashed,
        durationMs: turnDurationMs(session),
        msToFirstToken: null,
        inputTokens: 0,
        outputTokens: 0,
        reportedCostNanoUsd: null,
      });
    }
    disposeHandle(session);
  }

  // /////////////////////////////////////////////
  /* Turn scheduling */
  // /////////////////////////////////////////////

  function readRunningTurns(): number {
    let count = 0;
    for (const session of sessions.values()) {
      if (session.turnRunning) count += 1;
    }
    return count;
  }

  function hasRunningTurnInWorktree(worktreeId: string): boolean {
    for (const session of sessions.values()) {
      if (session.turnRunning && session.worktreeId === worktreeId) return true;
    }
    return false;
  }

  function removeFromWaiting(agentSessionId: string): void {
    const index = waitingQueue.indexOf(agentSessionId);
    if (index !== -1) waitingQueue.splice(index, 1);
  }

  function republishQueuePositions(): void {
    waitingQueue.forEach((id, index) => {
      const session = sessions.get(id);
      if (session !== undefined) {
        publishTurnState(session, AgentSessionStatus.Idle, index + 1, null);
      }
    });
  }

  function promoteNextWaiting(): void {
    if (credentialInvalid) return;
    while (
      readRunningTurns() < WORKBENCH_MAX_RUNNING_TURNS &&
      waitingQueue.length > 0
    ) {
      const nextId = waitingQueue.shift();
      if (nextId === undefined) return;
      const next = sessions.get(nextId);
      if (next === undefined || next.activeTurn === null || next.turnRunning) {
        continue;
      }
      startTurn(next);
    }
    republishQueuePositions();
  }

  function startTurn(session: SupervisedSession): void {
    const turn = session.activeTurn;
    if (turn === null) return;
    if (session.handle === null && !spawnSession(session)) {
      resolveTurn(session, {
        outcome: AgentTurnOutcome.Failed,
        errorKind: AgentTurnErrorKind.ExecutionError,
        durationMs: 0,
        msToFirstToken: null,
        inputTokens: 0,
        outputTokens: 0,
        reportedCostNanoUsd: null,
      });
      return;
    }

    session.turnRunning = true;
    turn.startedAtMs = performance.now();
    turn.turnStartedAtIso = new Date().toISOString();
    session.handle?.send(turn.text);
    publishTurnState(
      session,
      AgentSessionStatus.Running,
      null,
      turn.turnStartedAtIso,
    );
  }

  function turnDurationMs(session: SupervisedSession): number {
    const turn = session.activeTurn;
    if (turn === null || !session.turnRunning) return 0;
    return clampDuration(performance.now() - turn.startedAtMs);
  }

  // Stamps the ordinal, streams the frame, persists the row, records the session
  // event, then frees the slot and starts whatever was waiting behind it.
  function resolveTurn(
    session: SupervisedSession,
    resolution: TurnResolution,
  ): void {
    const turn = session.activeTurn;
    if (turn === null) return;
    const ordinal = session.nextOrdinal++;
    const toolUseCount = turn.toolUseCount;
    const providerSessionId = session.providerSessionId;

    publishStream(session.id, {
      kind: AgentStreamEventKind.TurnResult,
      payload: {
        ordinal,
        outcome: resolution.outcome,
        errorKind: resolution.errorKind,
        durationMs: resolution.durationMs,
        msToFirstToken: resolution.msToFirstToken,
        inputTokens: resolution.inputTokens,
        outputTokens: resolution.outputTokens,
        reportedCostNanoUsd: resolution.reportedCostNanoUsd,
        toolUseCount,
        providerSessionId,
      },
    });
    persist(session, ordinal, AgentMessageRole.System, {
      kind: AgentTranscriptEntryKind.TurnResult,
      outcome: resolution.outcome,
      errorKind: resolution.errorKind,
      durationMs: resolution.durationMs,
      msToFirstToken: resolution.msToFirstToken,
      inputTokens: resolution.inputTokens,
      outputTokens: resolution.outputTokens,
      reportedCostNanoUsd: resolution.reportedCostNanoUsd,
      toolUseCount,
      providerSessionId,
    });
    emitTurnEvent(session, resolution, toolUseCount);
    finalizeActiveTurn(session);
  }

  function emitTurnEvent(
    session: SupervisedSession,
    resolution: TurnResolution,
    toolUseCount: number,
  ): void {
    const base = { worktreeId: session.worktreeId, agentSessionId: session.id };
    if (resolution.outcome === AgentTurnOutcome.Completed) {
      track({
        kind: AssessmentSessionEventKind.AgentTurnCompleted,
        ...base,
        payload: {
          durationMs: resolution.durationMs,
          msToFirstToken: resolution.msToFirstToken,
          inputTokens: resolution.inputTokens,
          outputTokens: resolution.outputTokens,
          reportedCostNanoUsd: resolution.reportedCostNanoUsd,
          toolUseCount,
        },
      });
      return;
    }
    if (resolution.outcome === AgentTurnOutcome.Interrupted) {
      track({
        kind: AssessmentSessionEventKind.AgentTurnInterrupted,
        ...base,
        payload: { durationMs: resolution.durationMs },
      });
      return;
    }
    track({
      kind: AssessmentSessionEventKind.AgentTurnFailed,
      ...base,
      payload: {
        errorKind: resolution.errorKind ?? AgentTurnErrorKind.Unknown,
        durationMs: resolution.durationMs,
      },
    });
  }

  function finalizeActiveTurn(session: SupervisedSession): void {
    const turn = session.activeTurn;
    if (turn?.interruptTimer != null) clearTimeout(turn.interruptTimer);
    session.activeTurn = null;
    session.turnRunning = false;
    promoteNextWaiting();
    if (session.handle !== null && session.activeTurn === null) {
      armIdleTimer(session);
    }
  }

  // /////////////////////////////////////////////
  /* Idle disposal */
  // /////////////////////////////////////////////

  function cancelIdleTimer(session: SupervisedSession): void {
    if (session.idleTimer !== null) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
  }

  function armIdleTimer(session: SupervisedSession): void {
    cancelIdleTimer(session);
    if (session.handle === null) return;
    session.idleTimer = setTimeout(() => {
      session.idleTimer = null;
      if (session.activeTurn === null) disposeHandle(session);
    }, WORKBENCH_AGENT_IDLE_DISPOSE_MS);
  }

  // /////////////////////////////////////////////
  /* Stream handling */
  // /////////////////////////////////////////////

  function markFirstToken(turn: SupervisedTurn): void {
    if (turn.firstTokenAtMs === null) turn.firstTokenAtMs = performance.now();
  }

  function msToFirstToken(turn: SupervisedTurn): number | null {
    return turn.firstTokenAtMs === null
      ? null
      : clampDuration(turn.firstTokenAtMs - turn.startedAtMs);
  }

  function handleStreamEvent(
    session: SupervisedSession,
    event: AgentStreamEvent,
  ): void {
    switch (event.kind) {
      case AgentStreamEventKind.SessionInit: {
        if (event.payload.providerSessionId !== null) {
          session.providerSessionId = event.payload.providerSessionId;
        }
        publishStream(session.id, event);
        return;
      }

      case AgentStreamEventKind.AssistantDelta: {
        const turn = session.activeTurn;
        if (turn === null) return;
        markFirstToken(turn);
        if (turn.openText === null) {
          turn.openText = { ordinal: session.nextOrdinal++, text: "" };
        }
        turn.openText.text += event.payload.text;
        publishStream(session.id, {
          kind: AgentStreamEventKind.AssistantDelta,
          payload: { ordinal: turn.openText.ordinal, text: event.payload.text },
        });
        return;
      }

      case AgentStreamEventKind.AssistantMessage: {
        const turn = session.activeTurn;
        if (turn === null) return;
        markFirstToken(turn);
        const ordinal = turn.openText?.ordinal ?? session.nextOrdinal++;
        publishStream(session.id, {
          kind: AgentStreamEventKind.AssistantMessage,
          payload: { ordinal, text: event.payload.text },
        });
        persist(session, ordinal, AgentMessageRole.Assistant, {
          kind: AgentTranscriptEntryKind.AssistantText,
          text: event.payload.text,
          isPartial: false,
        });
        turn.openText = null;
        return;
      }

      case AgentStreamEventKind.ToolUse: {
        const turn = session.activeTurn;
        if (turn === null) return;
        markFirstToken(turn);
        const ordinal = session.nextOrdinal++;
        publishStream(session.id, {
          kind: AgentStreamEventKind.ToolUse,
          payload: { ...event.payload, ordinal },
        });
        persist(session, ordinal, AgentMessageRole.Assistant, {
          kind: AgentTranscriptEntryKind.ToolUse,
          toolUseId: event.payload.toolUseId,
          toolName: event.payload.toolName,
          toolKind: event.payload.toolKind,
          detail: event.payload.detail,
        });
        turn.toolUseCount += 1;
        turn.openTools.set(event.payload.toolUseId, {
          toolName: event.payload.toolName,
          toolKind: event.payload.toolKind,
          path: toWorktreeRelativePath(
            worktreesById.get(session.worktreeId)?.path,
            event.payload.detail,
          ),
          startedAtMs: performance.now(),
        });
        return;
      }

      case AgentStreamEventKind.ToolResult: {
        const turn = session.activeTurn;
        if (turn === null) return;
        const ordinal = session.nextOrdinal++;
        const open = turn.openTools.get(event.payload.toolUseId);
        const durationMs =
          open === undefined
            ? 0
            : clampDuration(performance.now() - open.startedAtMs);
        publishStream(session.id, {
          kind: AgentStreamEventKind.ToolResult,
          payload: { ...event.payload, ordinal, durationMs },
        });
        persist(session, ordinal, AgentMessageRole.Tool, {
          kind: AgentTranscriptEntryKind.ToolResult,
          toolUseId: event.payload.toolUseId,
          isError: event.payload.isError,
          output: event.payload.output,
          durationMs,
        });
        if (open !== undefined) {
          track({
            kind: AssessmentSessionEventKind.AgentToolUsed,
            worktreeId: session.worktreeId,
            agentSessionId: session.id,
            payload: {
              toolName: open.toolName,
              toolKind: open.toolKind,
              path: open.path,
              durationMs,
              isError: event.payload.isError,
            },
          });
          turn.openTools.delete(event.payload.toolUseId);
        }
        return;
      }

      case AgentStreamEventKind.TurnResult: {
        const turn = session.activeTurn;
        if (turn === null) return;
        resolveTurn(session, {
          outcome: event.payload.outcome,
          errorKind: event.payload.errorKind,
          durationMs: clampDuration(performance.now() - turn.startedAtMs),
          msToFirstToken: msToFirstToken(turn),
          inputTokens: event.payload.inputTokens,
          outputTokens: event.payload.outputTokens,
          reportedCostNanoUsd: event.payload.reportedCostNanoUsd,
        });
        if (event.payload.errorKind === AgentTurnErrorKind.CredentialInvalid) {
          handleAuthFailure();
        }
        return;
      }

      case AgentStreamEventKind.AgentError: {
        publishStream(session.id, event);
        if (event.payload.errorKind === AgentTurnErrorKind.CredentialInvalid) {
          handleAuthFailure();
        }
        return;
      }
    }
  }

  // /////////////////////////////////////////////
  /* Driver bookkeeping */
  // /////////////////////////////////////////////

  function setDriver(session: SupervisedSession, socket: WorkbenchSocket): void {
    const previous = session.driverSocket;
    if (previous === socket) {
      sendDriverChanged(socket, session.id, true);
      return;
    }
    session.driverSocket = socket;
    if (previous !== null) sendDriverChanged(previous, session.id, false);
    sendDriverChanged(socket, session.id, true);
  }

  // /////////////////////////////////////////////
  /* Commands */
  // /////////////////////////////////////////////

  function requireDriver(
    session: SupervisedSession,
    input: AgentCommandInput,
  ): boolean {
    if (session.driverSocket === input.socket) return true;
    publishError(
      input.requestId,
      WorkbenchErrorCode.WorkbenchNotDriver,
      "Only the driving connection can control this session",
    );
    return false;
  }

  return {
    adoptWorktrees: (worktrees) => {
      for (const worktree of worktrees) worktreesById.set(worktree.id, worktree);
    },

    // The worktree's row and every session on it are already closed in Postgres;
    // this ends the live processes the delete left running in the sandbox.
    disposeWorktree: (worktreeId) => {
      for (const session of sessions.values()) {
        if (session.worktreeId !== worktreeId) continue;
        if (session.activeTurn !== null) {
          removeFromWaiting(session.id);
          resolveTurn(session, {
            outcome: AgentTurnOutcome.Interrupted,
            errorKind: null,
            durationMs: turnDurationMs(session),
            msToFirstToken: null,
            inputTokens: 0,
            outputTokens: 0,
            reportedCostNanoUsd: null,
          });
        }
        disposeHandle(session);
        track({
          kind: AssessmentSessionEventKind.AgentSessionClosed,
          worktreeId: session.worktreeId,
          agentSessionId: session.id,
          payload: { turnCount: session.turnCount },
        });
        publishTurnState(session, AgentSessionStatus.Closed, null, null);
        sessions.delete(session.id);
      }
      worktreesById.delete(worktreeId);
    },

    handleAttach: ({ socket, agentSessionId, requestId, claimDriver }) => {
      void ensureRegistered(agentSessionId).then((session) => {
        if (session === null) {
          publishError(
            requestId,
            WorkbenchErrorCode.AgentSessionNotFound,
            "No such agent session in this sandbox",
          );
          return;
        }
        if (claimDriver) {
          setDriver(session, socket);
          return;
        }
        sendDriverChanged(socket, session.id, session.driverSocket === socket);
      });
    },

    submitPrompt: ({
      socket,
      agentSessionId,
      requestId,
      text,
      composeMs,
      pastedCharCount,
    }) => {
      const session = sessions.get(agentSessionId);
      if (session === undefined) {
        publishError(
          requestId,
          WorkbenchErrorCode.AgentSessionNotFound,
          "No such agent session in this sandbox",
        );
        return;
      }
      if (!requireDriver(session, { socket, agentSessionId, requestId })) return;
      if (session.activeTurn !== null) {
        publishError(
          requestId,
          WorkbenchErrorCode.AgentSessionBusy,
          "A turn is already in flight for this session",
        );
        return;
      }
      if (readActiveToken() === null) {
        publishError(
          requestId,
          WorkbenchErrorCode.AgentCredentialMissing,
          "Connect a Claude credential before prompting",
        );
        return;
      }

      cancelIdleTimer(session);
      const ordinal = session.nextOrdinal++;
      session.activeTurn = {
        requestId,
        promptOrdinal: ordinal,
        text,
        startedAtMs: 0,
        turnStartedAtIso: "",
        firstTokenAtMs: null,
        toolUseCount: 0,
        openText: null,
        openTools: new Map(),
        interruptTimer: null,
      };

      persist(session, ordinal, AgentMessageRole.User, {
        kind: AgentTranscriptEntryKind.UserPrompt,
        text,
      });
      track({
        kind: AssessmentSessionEventKind.PromptSubmitted,
        worktreeId: session.worktreeId,
        agentSessionId: session.id,
        payload: {
          text,
          textTruncated: false,
          charCount: text.length,
          wordCount: countWords(text),
          composeMs: clampDuration(composeMs),
          pastedCharCount,
        },
      });
      publishPromptAccepted(session, ordinal, text, requestId);

      if (readRunningTurns() < WORKBENCH_MAX_RUNNING_TURNS) {
        startTurn(session);
        return;
      }
      waitingQueue.push(session.id);
      publishTurnState(
        session,
        AgentSessionStatus.Idle,
        waitingQueue.length,
        null,
      );
    },

    interruptTurn: ({ socket, agentSessionId, requestId }) => {
      const session = sessions.get(agentSessionId);
      if (session === undefined) {
        publishError(
          requestId,
          WorkbenchErrorCode.AgentSessionNotFound,
          "No such agent session in this sandbox",
        );
        return;
      }
      if (!requireDriver(session, { socket, agentSessionId, requestId })) return;
      const turn = session.activeTurn;
      if (turn === null) return;

      // A turn still waiting for a slot never ran, so it resolves as a
      // zero-duration interrupt without ever touching a Claude process.
      if (!session.turnRunning) {
        removeFromWaiting(session.id);
        resolveTurn(session, {
          outcome: AgentTurnOutcome.Interrupted,
          errorKind: null,
          durationMs: 0,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
        });
        return;
      }

      void session.handle?.interrupt().catch((error: unknown) => {
        console.error("[agent] interrupt failed", error);
      });
      // If the provider never delivers the interrupted result, the process is
      // wedged: fail the turn and drop the handle so the next prompt respawns.
      turn.interruptTimer = setTimeout(() => {
        if (session.activeTurn !== turn) return;
        resolveTurn(session, {
          outcome: AgentTurnOutcome.Failed,
          errorKind: AgentTurnErrorKind.ProviderCrashed,
          durationMs: turnDurationMs(session),
          msToFirstToken: msToFirstToken(turn),
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
        });
        disposeHandle(session);
      }, WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS);
    },

    closeSession: ({ socket, agentSessionId, requestId }) => {
      const session = sessions.get(agentSessionId);
      if (session === undefined) {
        publishError(
          requestId,
          WorkbenchErrorCode.AgentSessionNotFound,
          "No such agent session in this sandbox",
        );
        return;
      }
      if (!requireDriver(session, { socket, agentSessionId, requestId })) return;

      if (session.activeTurn !== null) {
        removeFromWaiting(session.id);
        resolveTurn(session, {
          outcome: AgentTurnOutcome.Interrupted,
          errorKind: null,
          durationMs: turnDurationMs(session),
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
        });
      }
      disposeHandle(session);
      track({
        kind: AssessmentSessionEventKind.AgentSessionClosed,
        worktreeId: session.worktreeId,
        agentSessionId: session.id,
        payload: { turnCount: session.turnCount },
      });
      publishTurnState(session, AgentSessionStatus.Closed, null, null);
      broadcaster.detachChannel(socket, toAgentRef(agentSessionId));
      sessions.delete(agentSessionId);
    },

    readRunningTurns,
    hasRunningTurnInWorktree,
  };
}
