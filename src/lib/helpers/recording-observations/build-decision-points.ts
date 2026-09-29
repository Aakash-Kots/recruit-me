import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import {
  RECORDING_OBSERVATION_LEDGER_MATCH_MS,
  RECORDING_OBSERVATION_PERMISSION_PAIRING_MS,
  RECORDING_OBSERVATION_POST_TURN_PATHS,
} from "@/lib/constants/recording-observations";
import { CodeEditStatus } from "@/lib/enums/harness";
import {
  DecisionPointOutcome,
  DecisionPointSource,
} from "@/lib/enums/recording-observations";
import { AssessmentSessionEventKind, WorkbenchToolKind } from "@/lib/enums/workbench";
import type {
  DecisionPoint,
  RecordingObservationAgentSession,
  RecordingObservationCodeEdit,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildDecisionPointsInput = {
  windows: readonly RecordingObservationWindow[];
  events: readonly ReasoningSliceEvent[];
  codeEdits: readonly RecordingObservationCodeEdit[];
  agentSessions: readonly RecordingObservationAgentSession[];
};

type EventOfKind<TKind extends AssessmentSessionEventKind> = Extract<
  ReasoningSliceEvent,
  { kind: TKind }
>;

type ToolUsedEvent = EventOfKind<AssessmentSessionEventKind.AgentToolUsed>;

type PermissionRequestedEvent =
  EventOfKind<AssessmentSessionEventKind.AgentPermissionRequested>;

// A plain Omit over the union collapses the per-source fields, so it is distributed.
type DecisionPointDraft = DecisionPoint extends infer TPoint
  ? TPoint extends DecisionPoint
    ? Omit<TPoint, "key" | "windowKey" | "visibleUntil" | "truncated">
    : never
  : never;

type PromptPairing = {
  drafts: DecisionPointDraft[];
  usedEventIds: ReadonlySet<string>;
  usedEditIds: ReadonlySet<string>;
};

type PairPermissionRequestInput = {
  request: PermissionRequestedEvent;
  events: readonly ReasoningSliceEvent[];
  codeEdits: readonly RecordingObservationCodeEdit[];
  pairing: PromptPairing;
};

type FindPromptedCodeEditInput = {
  request: PermissionRequestedEvent;
  toolUse: ToolUsedEvent | undefined;
  codeEdits: readonly RecordingObservationCodeEdit[];
  usedEditIds: ReadonlySet<string>;
};

type ListPostTurnReviewsInput = {
  events: readonly ReasoningSliceEvent[];
  agentSessions: readonly RecordingObservationAgentSession[];
};

type PlacedDecisionPoint = {
  draft: DecisionPointDraft;
  window: RecordingObservationWindow;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EDIT_TOOL_KINDS: ReadonlySet<WorkbenchToolKind> = new Set([
  WorkbenchToolKind.FileEdit,
  WorkbenchToolKind.FileWrite,
]);

const LEDGER_OUTCOMES: Readonly<Record<CodeEditStatus, DecisionPointOutcome | null>> = {
  [CodeEditStatus.Proposed]: null,
  [CodeEditStatus.Applied]: DecisionPointOutcome.Applied,
  [CodeEditStatus.Modified]: DecisionPointOutcome.Modified,
  [CodeEditStatus.Rejected]: DecisionPointOutcome.Rejected,
  [CodeEditStatus.Failed]: DecisionPointOutcome.Failed,
};

const SOURCE_ORDER: Readonly<Record<DecisionPointSource, number>> = {
  [DecisionPointSource.Edit]: 0,
  [DecisionPointSource.Permission]: 1,
  [DecisionPointSource.PostTurnReview]: 2,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The events of one kind, narrowed to that kind's payload. */
function eventsOfKind<TKind extends AssessmentSessionEventKind>(
  events: readonly ReasoningSliceEvent[],
  kind: TKind,
): EventOfKind<TKind>[] {
  return events.filter((event): event is EventOfKind<TKind> => event.kind === kind);
}

// Ledger times and harness times are both the server's receipt of a hook, so the
// proposal nearest the prompt is the one it asked about.
/** The unused ledger edit a prompted edit tool call proposed, if the ledger holds it. */
function findPromptedCodeEdit({
  request,
  toolUse,
  codeEdits,
  usedEditIds,
}: FindPromptedCodeEditInput): RecordingObservationCodeEdit | undefined {
  const requestMs = request.occurredAt.getTime();
  const toolPath = toolUse?.payload.path ?? null;
  return codeEdits
    .filter(
      (edit) =>
        !usedEditIds.has(edit.id) &&
        edit.agentSessionId === request.agentSessionId &&
        edit.toolName === request.payload.toolName &&
        edit.proposedAt !== null &&
        Math.abs(edit.proposedAt.getTime() - requestMs) <=
          RECORDING_OBSERVATION_LEDGER_MATCH_MS &&
        (toolPath === null || edit.path === toolPath),
    )
    .toSorted(
      (left, right) =>
        Math.abs((left.proposedAt?.getTime() ?? 0) - requestMs) -
        Math.abs((right.proposedAt?.getTime() ?? 0) - requestMs),
    )[0];
}

// A prompt carries only the tool's name, so it pairs with the next unused call of
// that tool in its session, the next denial, or the turn ending without either.
/** Answer one permission prompt from the telemetry after it, and record what it used up. */
function pairPermissionRequest({
  request,
  events,
  codeEdits,
  pairing,
}: PairPermissionRequestInput): PromptPairing {
  const askedMs = request.occurredAt.getTime();
  const { toolName, toolKind } = request.payload;
  const inSession = events.filter(
    (event) =>
      event.agentSessionId === request.agentSessionId &&
      event.occurredAt.getTime() >= askedMs,
  );
  const turnEnd = inSession.find(
    (event) =>
      event.kind === AssessmentSessionEventKind.AgentTurnCompleted ||
      event.kind === AssessmentSessionEventKind.AgentTurnInterrupted,
  );
  const horizonMs = Math.min(
    turnEnd?.occurredAt.getTime() ?? Number.POSITIVE_INFINITY,
    askedMs + RECORDING_OBSERVATION_PERMISSION_PAIRING_MS,
  );
  const answering = inSession.filter(
    (event) =>
      event.occurredAt.getTime() <= horizonMs && !pairing.usedEventIds.has(event.id),
  );
  const toolUse = eventsOfKind(answering, AssessmentSessionEventKind.AgentToolUsed).find(
    (event) => event.payload.toolName === toolName,
  );
  const denial =
    toolUse === undefined
      ? eventsOfKind(answering, AssessmentSessionEventKind.AgentPermissionDenied).find(
          (event) => event.payload.toolName === toolName,
        )
      : undefined;

  const isEdit = EDIT_TOOL_KINDS.has(toolKind);
  const codeEdit = isEdit
    ? findPromptedCodeEdit({ request, toolUse, codeEdits, usedEditIds: pairing.usedEditIds })
    : undefined;

  // PostToolUse lands once the tool has finished, so its run time is taken back off.
  const telemetryAnsweredAt =
    toolUse !== undefined
      ? new Date(Math.max(askedMs, toolUse.occurredAt.getTime() - toolUse.payload.durationMs))
      : (denial?.occurredAt ??
        (turnEnd !== undefined && turnEnd.occurredAt.getTime() <= horizonMs
          ? turnEnd.occurredAt
          : null));
  const answeredAt = telemetryAnsweredAt ?? codeEdit?.resolvedAt ?? null;

  const telemetryOutcome =
    toolUse !== undefined
      ? isEdit
        ? toolUse.payload.isError
          ? DecisionPointOutcome.Failed
          : DecisionPointOutcome.Applied
        : DecisionPointOutcome.Ran
      : denial !== undefined
        ? DecisionPointOutcome.Denied
        : DecisionPointOutcome.Unresolved;
  const ledgerOutcome = codeEdit === undefined ? null : LEDGER_OUTCOMES[codeEdit.status];

  const draft: DecisionPointDraft = {
    source: isEdit ? DecisionPointSource.Edit : DecisionPointSource.Permission,
    agentSessionId: request.agentSessionId,
    askedAt: request.occurredAt,
    answeredAt,
    latencyMs: answeredAt === null ? null : answeredAt.getTime() - askedMs,
    toolName,
    path: codeEdit?.path ?? toolUse?.payload.path ?? null,
    outcome: ledgerOutcome ?? telemetryOutcome,
  };
  const usedEventId = toolUse?.id ?? denial?.id;
  return {
    drafts: [...pairing.drafts, draft],
    usedEventIds:
      usedEventId === undefined
        ? pairing.usedEventIds
        : new Set([...pairing.usedEventIds, usedEventId]),
    usedEditIds:
      codeEdit === undefined
        ? pairing.usedEditIds
        : new Set([...pairing.usedEditIds, codeEdit.id]),
  };
}

/** Every session that reports to a top-level session, the session itself included. */
function listSessionFamily(
  rootId: string,
  agentSessions: readonly RecordingObservationAgentSession[],
): string[] {
  const children = agentSessions.filter(
    (session) => session.parentAgentSessionId === rootId,
  );
  return [rootId, ...children.flatMap((child) => listSessionFamily(child.id, agentSessions))];
}

// Edits that ran without a prompt (accept-edits, bypass, a session-wide allow) are
// only reviewable here, between the turn ending and the candidate prompting again.
// Sub-agents' edits count toward the turn that spawned them.
/** A post-turn review for each top-level turn that applied at least one edit. */
function listPostTurnReviews({
  events,
  agentSessions,
}: ListPostTurnReviewsInput): DecisionPointDraft[] {
  const subAgentIds = new Set(
    agentSessions
      .filter((session) => session.parentAgentSessionId !== null)
      .map((session) => session.id),
  );
  const prompts = eventsOfKind(events, AssessmentSessionEventKind.PromptSubmitted);
  const toolUses = eventsOfKind(events, AssessmentSessionEventKind.AgentToolUsed);

  return eventsOfKind(events, AssessmentSessionEventKind.AgentTurnCompleted)
    .filter((turn) => !subAgentIds.has(turn.agentSessionId))
    .flatMap((turn): DecisionPointDraft[] => {
      const endedMs = turn.occurredAt.getTime();
      const sessionPrompts = prompts.filter(
        (prompt) => prompt.agentSessionId === turn.agentSessionId,
      );
      const startedMs =
        sessionPrompts.findLast((prompt) => prompt.occurredAt.getTime() <= endedMs)
          ?.occurredAt.getTime() ?? Number.NEGATIVE_INFINITY;
      const family = new Set(listSessionFamily(turn.agentSessionId, agentSessions));
      const appliedEdits = toolUses.filter(
        (toolUse) =>
          family.has(toolUse.agentSessionId) &&
          EDIT_TOOL_KINDS.has(toolUse.payload.toolKind) &&
          !toolUse.payload.isError &&
          toolUse.payload.isInterrupt !== true &&
          toolUse.occurredAt.getTime() >= startedMs &&
          toolUse.occurredAt.getTime() <= endedMs,
      );
      if (appliedEdits.length === 0) return [];

      const nextPrompt = sessionPrompts.find(
        (prompt) => prompt.occurredAt.getTime() > endedMs,
      );
      return [
        {
          source: DecisionPointSource.PostTurnReview,
          agentSessionId: turn.agentSessionId,
          askedAt: turn.occurredAt,
          answeredAt: nextPrompt?.occurredAt ?? null,
          latencyMs:
            nextPrompt === undefined ? null : nextPrompt.occurredAt.getTime() - endedMs,
          appliedEditCount: appliedEdits.length,
          paths: [
            ...new Set(appliedEdits.flatMap((toolUse) => toolUse.payload.path ?? [])),
          ].slice(0, RECORDING_OBSERVATION_POST_TURN_PATHS),
        },
      ];
    });
}

// A window's seam with the one before it is up to the gap tolerance wide, and a
// decision asked inside it belongs to the window that opens next.
/** The window a decision was asked in, or undefined when it fell in a gap. */
function findAskedInWindow(
  askedAt: Date,
  windows: readonly RecordingObservationWindow[],
): RecordingObservationWindow | undefined {
  const askedMs = askedAt.getTime();
  return windows.find(
    (window) =>
      askedMs <= window.endedAt.getTime() &&
      askedMs >= window.startedAt.getTime() - ASSESSMENT_RECORDING_GAP_TOLERANCE_MS,
  );
}

// Keys are numbered across every window before any cap, so dropping a window
// never renumbers the decisions in the ones kept. A decision asked while nothing
// was recorded has no footage to describe and is left out.
/** Every decision point inside a recording's windows, keyed `D1…Dn` by when it was asked. */
export function buildDecisionPoints({
  windows,
  events,
  codeEdits,
  agentSessions,
}: BuildDecisionPointsInput): DecisionPoint[] {
  const ordered = events.toSorted(
    (left, right) =>
      left.occurredAt.getTime() - right.occurredAt.getTime() ||
      left.id.localeCompare(right.id),
  );

  const { drafts: promptDrafts } = eventsOfKind(
    ordered,
    AssessmentSessionEventKind.AgentPermissionRequested,
  ).reduce<PromptPairing>(
    (pairing, request) =>
      pairPermissionRequest({ request, events: ordered, codeEdits, pairing }),
    { drafts: [], usedEventIds: new Set(), usedEditIds: new Set() },
  );
  const drafts = [
    ...promptDrafts,
    ...listPostTurnReviews({ events: ordered, agentSessions }),
  ];

  return drafts
    .flatMap((draft): PlacedDecisionPoint[] => {
      const window = findAskedInWindow(draft.askedAt, windows);
      return window === undefined ? [] : [{ draft, window }];
    })
    .toSorted(
      (left, right) =>
        left.draft.askedAt.getTime() - right.draft.askedAt.getTime() ||
        SOURCE_ORDER[left.draft.source] - SOURCE_ORDER[right.draft.source] ||
        left.draft.agentSessionId.localeCompare(right.draft.agentSessionId),
    )
    .map(({ draft, window }, index): DecisionPoint => {
      const windowEndMs = window.endedAt.getTime();
      const truncated =
        draft.answeredAt === null || draft.answeredAt.getTime() > windowEndMs;
      return {
        ...draft,
        key: `D${index + 1}`,
        windowKey: window.key,
        visibleUntil: truncated || draft.answeredAt === null ? window.endedAt : draft.answeredAt,
        truncated,
      };
    });
}
