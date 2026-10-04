import {
  CAPTURE_PERMISSION_PAIR_WINDOW_MS,
  CAPTURE_PERMISSION_PATH_SKEW_MS,
} from "@/lib/constants/capture";
import { AgentSpanKind, AgentSpanOutcome } from "@/lib/enums/capture";
import { ClaudeEditToolName } from "@/lib/enums/harness";
import type {
  AgentSpanRow,
  ProjectedAgentTurnRow,
  PermissionDenial,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PairPermissionsInput = {
  spans: readonly AgentSpanRow[];
  denials: readonly PermissionDenial[];
  turns: readonly ProjectedAgentTurnRow[];
};

// What a permission prompt can be answered by: the gated call finishing, or a denial.
type GatedOutcome = {
  key: string;
  sessionId: string;
  toolName: string;
  targetPaths: string[];
  occurredAt: Date;
  /** The call that ran, or null for a denial. */
  toolSpan: AgentSpanRow | null;
  deniedReason: string | null;
};

// Ties at one instant break by id, so the pairing never depends on input order.
type TimeOrderKey = {
  occurredMs: number;
  key: string;
};

type IsPairableInput = {
  request: AgentSpanRow;
  outcome: GatedOutcome;
  turnEndedAtById: ReadonlyMap<string, Date | null>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EDIT_TOOL_NAMES: readonly string[] = Object.values(ClaudeEditToolName);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function compareByTime(left: TimeOrderKey, right: TimeOrderKey): number {
  return left.occurredMs - right.occurredMs || (left.key < right.key ? -1 : 1);
}

// Within the earlier of the request's turn end and the pair window; an edit must
// also name the same file, and its call must have opened beside the request.
function isPairable({
  request,
  outcome,
  turnEndedAtById,
}: IsPairableInput): boolean {
  if (
    request.sessionId !== outcome.sessionId ||
    request.toolName !== outcome.toolName
  ) {
    return false;
  }
  const requestMs = request.startedAt.getTime();
  const outcomeMs = outcome.occurredAt.getTime();
  const turnEndedAt =
    request.turnId === null ? null : turnEndedAtById.get(request.turnId);
  const deadlineMs = Math.min(
    requestMs + CAPTURE_PERMISSION_PAIR_WINDOW_MS,
    turnEndedAt?.getTime() ?? Number.POSITIVE_INFINITY,
  );
  if (outcomeMs < requestMs || outcomeMs > deadlineMs) return false;
  if (!EDIT_TOOL_NAMES.includes(request.toolName)) return true;
  if (request.targetPaths.join("\n") !== outcome.targetPaths.join("\n")) {
    return false;
  }
  return (
    outcome.toolSpan === null ||
    Math.abs(outcome.toolSpan.startedAt.getTime() - requestMs) <=
      CAPTURE_PERMISSION_PATH_SKEW_MS
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each outcome takes the earliest unpaired request it fits, so a denial and its
// retry answer two requests, never both the first.
/** Pair each permission span with the call or denial that answered it. */
export function pairPermissions({
  spans,
  denials,
  turns,
}: PairPermissionsInput): AgentSpanRow[] {
  const turnEndedAtById = new Map(turns.map((turn) => [turn.id, turn.endedAt]));
  const requests = spans
    .filter((span) => span.kind === AgentSpanKind.Permission)
    .toSorted((left, right) =>
      compareByTime(
        { occurredMs: left.startedAt.getTime(), key: left.id },
        { occurredMs: right.startedAt.getTime(), key: right.id },
      ),
    );
  const toolOutcomes = spans.flatMap((span): GatedOutcome[] =>
    span.kind === AgentSpanKind.ToolCall &&
    span.toolName !== null &&
    span.endedAt !== null
      ? [
          {
            key: span.id,
            sessionId: span.sessionId,
            toolName: span.toolName,
            targetPaths: span.targetPaths,
            occurredAt: span.endedAt,
            toolSpan: span,
            deniedReason: null,
          },
        ]
      : [],
  );
  const denialOutcomes = denials.map(
    (denial): GatedOutcome => ({
      key: denial.eventId,
      sessionId: denial.sessionId,
      toolName: denial.toolName,
      targetPaths: denial.targetPaths,
      occurredAt: denial.occurredAt,
      toolSpan: null,
      deniedReason: denial.reason,
    }),
  );
  const outcomes = [...toolOutcomes, ...denialOutcomes].toSorted(
    (left, right) =>
      compareByTime(
        { occurredMs: left.occurredAt.getTime(), key: left.key },
        { occurredMs: right.occurredAt.getTime(), key: right.key },
      ),
  );
  const outcomeByRequestId = new Map<string, GatedOutcome>();
  for (const outcome of outcomes) {
    const request = requests.find(
      (candidate) =>
        !outcomeByRequestId.has(candidate.id) &&
        isPairable({ request: candidate, outcome, turnEndedAtById }),
    );
    if (request) outcomeByRequestId.set(request.id, outcome);
  }
  return spans.map((span): AgentSpanRow => {
    const outcome = outcomeByRequestId.get(span.id);
    if (span.detail.kind !== AgentSpanKind.Permission || !outcome) return span;
    return {
      ...span,
      outcome:
        outcome.toolSpan === null
          ? AgentSpanOutcome.Denied
          : AgentSpanOutcome.Allowed,
      endedAt: outcome.occurredAt,
      parentSpanId: outcome.toolSpan?.id ?? span.parentSpanId,
      detail: { ...span.detail, deniedReason: outcome.deniedReason },
    };
  });
}
