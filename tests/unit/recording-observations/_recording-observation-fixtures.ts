import { CodeEditStatus } from "@/lib/enums/harness";
import {
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import type {
  RecordingObservationClip,
  RecordingObservationCodeEdit,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClipInput = {
  /** One-based, as the context labels it. */
  index: number;
  segmentId: string;
  /** Seconds after the fixture epoch the clip starts. */
  start: number;
};

type EventInput<TKind extends AssessmentSessionEventKind> = {
  id: string;
  seconds: number;
  kind: TKind;
  agentSessionId?: string | null;
  payload: Extract<ReasoningSliceEvent, { kind: TKind }>["payload"];
};

type ToolEventInput = {
  id: string;
  seconds: number;
  toolName: string;
  toolKind: WorkbenchToolKind;
  agentSessionId?: string;
};

type ToolUsedInput = ToolEventInput & {
  path?: string | null;
  durationMs?: number;
  isError?: boolean;
};

type SessionMomentInput = {
  id: string;
  seconds: number;
  agentSessionId?: string;
};

type PromptInput = SessionMomentInput & {
  text?: string;
};

type CodeEditInput = {
  id: string;
  proposedSeconds: number;
  resolvedSeconds?: number;
  status: CodeEditStatus;
  path: string;
  toolName?: string;
  agentSessionId?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EPOCH_MS = Date.parse("2026-09-28T14:00:00.000Z");

/** The agent session fixtures default to. */
export const SESSION_ID = "ses_1";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** The instant a number of seconds after the fixture epoch. */
export function at(seconds: number): Date {
  return new Date(EPOCH_MS + seconds * 1_000);
}

/** A one-minute clip of the default take. */
export function clip({
  index,
  segmentId,
  start,
}: ClipInput): RecordingObservationClip {
  return {
    index,
    segmentId,
    storageKey: `recordings/rec_1/${segmentId}.webm`,
    mimeType: "video/webm",
    startedAt: at(start),
    endedAt: at(start + 60),
  };
}

/** A stored event of any kind, cast once so per-variant shapes stay terse. */
export function sessionEvent<TKind extends AssessmentSessionEventKind>({
  id,
  seconds,
  kind,
  agentSessionId = SESSION_ID,
  payload,
}: EventInput<TKind>): ReasoningSliceEvent {
  return {
    id,
    worktreeId: "wt_1",
    agentSessionId,
    kind,
    payload,
    occurredAt: at(seconds),
    receivedAt: at(seconds),
  } as unknown as ReasoningSliceEvent;
}

/** An agent_permission_requested event. */
export function permissionRequested({
  id,
  seconds,
  toolName,
  toolKind,
  agentSessionId,
}: ToolEventInput): ReasoningSliceEvent {
  return sessionEvent({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.AgentPermissionRequested,
    payload: { toolName, toolKind },
  });
}

/** An agent_permission_denied event. */
export function permissionDenied({
  id,
  seconds,
  toolName,
  toolKind,
  agentSessionId,
}: ToolEventInput): ReasoningSliceEvent {
  return sessionEvent({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.AgentPermissionDenied,
    payload: { toolName, toolKind, reason: null },
  });
}

/** An agent_tool_used event, landing when the tool finished. */
export function toolUsed({
  id,
  seconds,
  toolName,
  toolKind,
  agentSessionId,
  path = null,
  durationMs = 0,
  isError = false,
}: ToolUsedInput): ReasoningSliceEvent {
  return sessionEvent({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.AgentToolUsed,
    payload: { toolName, toolKind, path, durationMs, isError },
  });
}

/** An agent_turn_completed event. */
export function turnCompleted({
  id,
  seconds,
  agentSessionId,
}: SessionMomentInput): ReasoningSliceEvent {
  return sessionEvent({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.AgentTurnCompleted,
    payload: {
      durationMs: 0,
      msToFirstToken: null,
      inputTokens: 0,
      outputTokens: 0,
      reportedCostNanoUsd: null,
      toolUseCount: 0,
    },
  });
}

/** A prompt_submitted event. */
export function promptSubmitted({
  id,
  seconds,
  agentSessionId,
  text = "make the tests pass",
}: PromptInput): ReasoningSliceEvent {
  return sessionEvent({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.PromptSubmitted,
    payload: {
      text,
      textTruncated: false,
      charCount: text.length,
      wordCount: 1,
      composeMs: 0,
      pastedCharCount: 0,
    },
  });
}

/** An agent_tool ledger row. */
export function codeEdit({
  id,
  proposedSeconds,
  resolvedSeconds,
  status,
  path,
  toolName = "Edit",
  agentSessionId = SESSION_ID,
}: CodeEditInput): RecordingObservationCodeEdit {
  return {
    id,
    agentSessionId,
    toolName,
    path,
    status,
    proposedAt: at(proposedSeconds),
    resolvedAt: resolvedSeconds === undefined ? null : at(resolvedSeconds),
  };
}
