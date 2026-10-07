import type { WSContext } from "hono/ws";
import {
  COPILOT_PROTOCOL_VERSION,
  COPILOT_REPLAY_RING_SIZE,
} from "@/lib/constants/copilot";
import {
  CopilotServerFrameKind,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import type {
  CopilotActionView,
  CopilotEntityRef,
  CopilotServerFrame,
} from "@/lib/schemas";
import { runCopilotTurn } from "@/server/services/copilot/run-copilot-turn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One thread's live-turn state: the replay clock, a bounded ring of recent
// frames, the sockets watching it, and the abort handle while a turn runs.
type ThreadHub = {
  seq: number;
  turnStartSeq: number;
  ring: CopilotServerFrame[];
  sockets: Set<WSContext>;
  abort: AbortController | null;
};

type StartCopilotTurnInput = {
  organizationId: string;
  actorUserId: string;
  threadId: string;
  userText: string;
  focus: readonly CopilotEntityRef[];
};

type SendCopilotFailureInput = {
  threadId: string;
  socket: WSContext;
  /** Diagnostics for the client log; the recruiter sees the copy for `reason`. */
  message: string;
  reason: CopilotTurnFailure;
};

type SendCopilotActionDecisionFailureInput = {
  threadId: string;
  socket: WSContext;
  actionId: string;
  message: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A pre-turn failure (rate limit, unexpected throw) has no persisted row to
// anchor to, so it rides a sentinel ordinal that sorts last and clobbers nothing.
const CONTROL_FAILURE_ORDINAL = Number.MAX_SAFE_INTEGER;

// One process holds every socket for a thread, so the hub is a module singleton.
const hubs = new Map<string, ThreadHub>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The thread's hub, created empty on first attach or first turn. */
function getOrCreateHub(threadId: string): ThreadHub {
  const existing = hubs.get(threadId);
  if (existing !== undefined) return existing;
  const created: ThreadHub = {
    seq: 0,
    turnStartSeq: 0,
    ring: [],
    sockets: new Set(),
    abort: null,
  };
  hubs.set(threadId, created);
  return created;
}

/** Drop a hub once no socket watches it and no turn is running. */
function collectHub(threadId: string, hub: ThreadHub): void {
  if (hub.sockets.size === 0 && hub.abort === null) hubs.delete(threadId);
}

/** Buffer a frame in the ring and fan it out to every open socket. */
function publish(hub: ThreadHub, frame: CopilotServerFrame): void {
  hub.ring = [...hub.ring, frame].slice(-COPILOT_REPLAY_RING_SIZE);
  for (const socket of hub.sockets) {
    if (socket.readyState === 1) socket.send(JSON.stringify(frame));
  }
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** Register a socket so it receives this thread's live frames. */
export function attachCopilotSocket(threadId: string, socket: WSContext): void {
  getOrCreateHub(threadId).sockets.add(socket);
}

/** Deregister a socket; the hub is dropped once idle. */
export function detachCopilotSocket(threadId: string, socket: WSContext): void {
  const hub = hubs.get(threadId);
  if (hub === undefined) return;
  hub.sockets.delete(socket);
  collectHub(threadId, hub);
}

// Replays only the in-flight turn: completed turns live in the database, which the
// client reloads on connect, so re-sending their frames would double-count text.
/** Resume a socket into a live turn by replaying the frames it has not seen. */
export function replayCopilotFrames(
  threadId: string,
  socket: WSContext,
  lastSeq: number | null,
): void {
  const hub = hubs.get(threadId);
  if (hub === undefined || hub.abort === null) return;

  const from = Math.max(lastSeq ?? -1, hub.turnStartSeq - 1);
  const oldest = hub.ring[0]?.seq ?? from + 1;
  if (oldest > from + 1) {
    socket.send(
      JSON.stringify({
        v: COPILOT_PROTOCOL_VERSION,
        seq: hub.seq,
        kind: CopilotServerFrameKind.ReplayGap,
      }),
    );
    return;
  }
  for (const frame of hub.ring) {
    if (frame.seq > from && socket.readyState === 1) {
      socket.send(JSON.stringify(frame));
    }
  }
}

/** Whether a turn is already streaming, so a second `user_message` is refused. */
export function isCopilotTurnRunning(threadId: string): boolean {
  const hub = hubs.get(threadId);
  return hub !== undefined && hub.abort !== null;
}

/** Abort the thread's in-flight turn; its runner persists the partial answer. */
export function cancelCopilotTurn(threadId: string): void {
  hubs.get(threadId)?.abort?.abort();
}

// Sent to one socket, not ringed: a pre-turn refusal is specific to the requester
// and leaves no row, so a second tab never needs to replay it.
/** Report a pre-turn failure (rate limit, unexpected error) to one socket. */
export function sendCopilotFailure({
  threadId,
  socket,
  message,
  reason,
}: SendCopilotFailureInput): void {
  const hub = getOrCreateHub(threadId);
  hub.seq += 1;
  if (socket.readyState === 1) {
    socket.send(
      JSON.stringify({
        v: COPILOT_PROTOCOL_VERSION,
        seq: hub.seq,
        kind: CopilotServerFrameKind.Failed,
        ordinal: CONTROL_FAILURE_ORDINAL,
        message,
        reason,
      }),
    );
  }
}

// Ringed and fanned out like a turn frame, so every tab on the thread, the
// decider's included, settles the card from the same server copy.
/** Tell every socket watching a thread what became of one of its actions. */
export function publishCopilotActionUpdate(
  threadId: string,
  action: CopilotActionView,
): void {
  const hub = hubs.get(threadId);
  if (hub === undefined) return;
  hub.seq += 1;
  publish(hub, {
    v: COPILOT_PROTOCOL_VERSION,
    seq: hub.seq,
    kind: CopilotServerFrameKind.ActionUpdated,
    action,
  });
}

// One socket, never ringed and never a turn failure: the refusal is the decider's
// alone, and a `failed` frame would end a turn that may still be streaming.
/** Report a decision the server refused before it touched the action. */
export function sendCopilotActionDecisionFailure({
  threadId,
  socket,
  actionId,
  message,
}: SendCopilotActionDecisionFailureInput): void {
  if (socket.readyState !== 1) return;
  socket.send(
    JSON.stringify({
      v: COPILOT_PROTOCOL_VERSION,
      seq: hubs.get(threadId)?.seq ?? 0,
      kind: CopilotServerFrameKind.ActionDecisionFailed,
      actionId,
      message,
    }),
  );
}

// Fire-and-forget: the turn owns its lifecycle and keeps running to persist even
// if every tab closes, since the database, not the ring, is the source of truth.
/** Start one copilot turn for a thread, fanning its frames out to every socket. */
export function startCopilotTurn(input: StartCopilotTurnInput): void {
  const hub = getOrCreateHub(input.threadId);
  if (hub.abort !== null) return;

  const controller = new AbortController();
  hub.abort = controller;
  hub.turnStartSeq = hub.seq + 1;

  void runTurn(hub, controller, input);
}

// /////////////////////////////////////////////
/* Helpers — turn driver */
// /////////////////////////////////////////////

/** Drive the turn generator, ringing and fanning out every frame it yields. */
async function runTurn(
  hub: ThreadHub,
  controller: AbortController,
  input: StartCopilotTurnInput,
): Promise<void> {
  try {
    for await (const frame of runCopilotTurn({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      threadId: input.threadId,
      userText: input.userText,
      focus: input.focus,
      nextSeq: () => {
        hub.seq += 1;
        return hub.seq;
      },
      signal: controller.signal,
    })) {
      publish(hub, frame);
    }
  } catch (error: unknown) {
    console.error(`[copilot] turn failed on thread ${input.threadId}:`, error);
    hub.seq += 1;
    publish(hub, {
      v: COPILOT_PROTOCOL_VERSION,
      seq: hub.seq,
      kind: CopilotServerFrameKind.Failed,
      ordinal: CONTROL_FAILURE_ORDINAL,
      message: "The assistant could not answer.",
      reason: CopilotTurnFailure.Errored,
    });
  } finally {
    hub.abort = null;
    collectHub(input.threadId, hub);
  }
}
