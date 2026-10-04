import {
  CAPTURE_CODE_CHANGE_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import {
  CaptureCapability,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { mergeEditChange } from "@/lib/helpers/capture-projector/merge-edit-change";
import { toEditChange } from "@/lib/helpers/capture-projector/to-edit-change";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import type {
  CodeChangeRow,
  ObservedEditChange,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedCaptureStream,
  ProjectedHookEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectEditChangesInput = {
  scopeId: string;
  streams: readonly ProjectedCaptureStream[];
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  /** Blob bodies by event id; a missing entry is unknown content. */
  blobs: Readonly<Record<string, string>>;
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
};

// One tool use's folded edit change, with the first hook that reported it.
type EditChangeFold = {
  firstEvent: ProjectedHookEvent;
  toolUseId: string;
  change: ObservedEditChange;
};

type ToRejectedAtInput = {
  fold: EditChangeFold;
  sessionId: string | null;
  turnId: string | null;
  context: ProjectEditChangesInput;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A proposal nobody answered was declined when its turn closed; a sub-agent's
// also closes at its own SubagentStop, whichever comes first after the proposal.
function toRejectedAt({
  fold,
  sessionId,
  turnId,
  context,
}: ToRejectedAtInput): Date | null {
  const { proposedAt } = fold.change;
  if (fold.change.status !== CodeChangeStatus.Proposed || !proposedAt) {
    return null;
  }
  const turnEnd =
    context.turns.rows.find(({ id }) => id === turnId)?.endedAt ?? null;
  const isSubagent =
    sessionId !== null &&
    sessionId !==
      context.sessions.topSessionIdByStreamId.get(fold.firstEvent.streamId);
  const subagentStop = isSubagent
    ? (context.events.find(
        (event) =>
          event.payload.hook_event_name === ClaudeHookEventName.SubagentStop &&
          context.sessions.sessionIdByEventId.get(event.id) === sessionId &&
          event.occurredAt >= proposedAt,
      )?.occurredAt ?? null)
    : null;
  const closes = [turnEnd, subagentStop].filter(
    (closedAt): closedAt is Date => closedAt !== null && closedAt >= proposedAt,
  );
  return closes.reduce<Date | null>(
    (earliest, closedAt) =>
      earliest === null || closedAt < earliest ? closedAt : earliest,
    null,
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Keyed by tool use and path, so the PreToolUse and the Post of one call, in
// either order, fold into the same change.
/** Fold a scope's edit-tool hooks into one agent code change per tool use. */
export async function projectEditChanges(
  input: ProjectEditChangesInput,
): Promise<CodeChangeRow[]> {
  const { scopeId, streams, events, blobs, sessions, turns } = input;
  const editStreamIds = new Set(
    streams
      .filter(({ capabilities }) =>
        capabilities.includes(CaptureCapability.Edits),
      )
      .map(({ id }) => id),
  );
  const folds = new Map<string, EditChangeFold>();
  for (const event of events) {
    if (!editStreamIds.has(event.streamId)) continue;
    const change = toEditChange({ event, blobBody: blobs[event.id] });
    const toolUseId =
      "tool_use_id" in event.payload ? event.payload.tool_use_id : undefined;
    if (!change || !toolUseId) continue;
    const key = `${event.streamId}|${toolUseId}|${change.path}`;
    const existing = folds.get(key);
    folds.set(
      key,
      existing
        ? {
            ...existing,
            change: mergeEditChange({
              existing: existing.change,
              incoming: change,
            }),
          }
        : { firstEvent: event, toolUseId, change },
    );
  }

  return Promise.all(
    [...folds.values()].map(async (fold): Promise<CodeChangeRow> => {
      const { firstEvent, toolUseId, change } = fold;
      const sessionId = sessions.sessionIdByEventId.get(firstEvent.id) ?? null;
      const turnId = turns.turnIdByEventId.get(firstEvent.id) ?? null;
      const rejectedAt = toRejectedAt({
        fold,
        sessionId,
        turnId,
        context: input,
      });
      return {
        ...change,
        id: await toCaptureRowId({
          namespace: CAPTURE_CODE_CHANGE_NAMESPACE,
          parts: [firstEvent.streamId, toolUseId, change.path],
        }),
        scopeId,
        projectorVersion: CAPTURE_PROJECTOR_VERSION,
        origin: CodeChangeOrigin.AgentTool,
        attributionBasis: CodeChangeAttributionBasis.EditHook,
        candidateSpanIds: null,
        status: rejectedAt ? CodeChangeStatus.Rejected : change.status,
        turnId,
        spanId: await toToolCallSpanId({
          streamId: firstEvent.streamId,
          toolUseId,
          eventId: firstEvent.id,
        }),
        sessionId,
        keptLines: null,
        rewrittenLines: null,
        revertedLines: null,
        resolvedAt: rejectedAt ?? change.resolvedAt,
      };
    }),
  );
}
