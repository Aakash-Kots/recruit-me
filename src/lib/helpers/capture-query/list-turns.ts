import {
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
  CAPTURE_WINDOW_ROW_KIND_ORDER,
} from "@/lib/constants/capture";
import {
  AgentSpanOutcome,
  CodeChangeStatus,
  HumanActionKind,
} from "@/lib/enums/capture";
import {
  CaptureEvidenceKeyKind,
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureTurnVerification,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import { CaptureQueryKeyNotFoundError } from "@/lib/errors/capture";
import {
  parseCaptureKey,
  toCaptureKey,
} from "@/lib/helpers/capture-query/capture-evidence-key";
import {
  compareCaptureQueryPositions,
  parseCaptureQueryCursor,
  toCaptureQueryCursor,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import { listTurnIntents } from "@/lib/helpers/capture-query/list-turn-intents";
import { matchesCapturePath } from "@/lib/helpers/capture-query/matches-capture-path";
import { toCaptureQueryUnavailable } from "@/lib/helpers/capture-query/to-capture-query-unavailable";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CodeChangeRow,
  PromptIntentLabel,
} from "@/lib/types/capture";
import type {
  CaptureQueryPosition,
  CaptureQueryResult,
  CaptureTurnCounts,
  CaptureTurnFilter,
  CaptureTurnPage,
  CaptureView,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListTurnsInput = {
  view: CaptureView;
  filter: CaptureTurnFilter;
  /** The position of the first turn to return; null starts at the oldest. */
  cursor: string | null;
  /** Already clamped by the caller. */
  limit: number;
};

type TurnContext = {
  turn: AgentTurnRow;
  spans: readonly AgentSpanRow[];
  changes: readonly CodeChangeRow[];
  intent: PromptIntentLabel | null;
  /** When the session's next prompt started; null when none followed. */
  nextStartMs: number | null;
  position: CaptureQueryPosition;
};

type MatchesFilterInput = {
  context: TurnContext;
  filter: CaptureTurnFilter;
  sessionId: string | null;
  /** When each failed check started, by agent or candidate. */
  failedCheckTimesMs: readonly number[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The session id an `S:` key names; throws when the view holds no such session. */
function toSessionId(view: CaptureView, sessionKey: string): string {
  const ref = parseCaptureKey(sessionKey);
  if (
    ref?.kind !== CaptureEvidenceKeyKind.Session ||
    !view.rows.sessions.some(({ id }) => id === ref.id)
  ) {
    throw new CaptureQueryKeyNotFoundError();
  }
  return ref.id;
}

/** Whether a turn ran no checks, ran them all clean, or saw one fail. */
function toVerification(
  spans: readonly AgentSpanRow[],
): CaptureTurnVerification {
  const checks = spans.filter(
    ({ verificationCategory }) => verificationCategory !== null,
  );
  if (checks.length === 0) return CaptureTurnVerification.None;
  return checks.some(({ outcome }) => outcome === AgentSpanOutcome.Failed)
    ? CaptureTurnVerification.Failed
    : CaptureTurnVerification.Passed;
}

/** Whether a turn ran in plan mode or wrote a plan. */
function isPlanMode(turn: AgentTurnRow): boolean {
  return (
    turn.permissionMode === ClaudePermissionMode.Plan ||
    turn.planSha256 !== null
  );
}

// An open turn never matches `failedVerificationAfter`: it has no end to look after.
/** Whether one turn passes every set field of a turn filter. */
function matchesFilter({
  context: { turn, spans, changes, intent, nextStartMs },
  filter,
  sessionId,
  failedCheckTimesMs,
}: MatchesFilterInput): boolean {
  const startMs = turn.startedAt.getTime();
  const endMs = (turn.endedAt ?? turn.startedAt).getTime();
  const { pathTouched } = filter;
  const failedAfter =
    turn.endedAt !== null &&
    failedCheckTimesMs.some(
      (ms) => ms > endMs && (nextStartMs === null || ms < nextStartMs),
    );
  return (
    (sessionId === null || turn.sessionId === sessionId) &&
    (filter.from === null || endMs >= filter.from.getTime()) &&
    (filter.to === null || startMs <= filter.to.getTime()) &&
    (filter.outcomes === null || filter.outcomes.includes(turn.outcome)) &&
    (filter.intents === null ||
      (intent !== null && filter.intents.includes(intent.intent))) &&
    (pathTouched === null ||
      spans.some(({ targetPaths }) =>
        targetPaths.some((path) =>
          matchesCapturePath({ path, query: pathTouched }),
        ),
      ) ||
      changes.some(({ path }) =>
        matchesCapturePath({ path, query: pathTouched }),
      )) &&
    (filter.planMode === null || isPlanMode(turn) === filter.planMode) &&
    (filter.verification === null ||
      toVerification(spans) === filter.verification) &&
    (filter.failedVerificationAfter === null ||
      failedAfter === filter.failedVerificationAfter)
  );
}

/** What one turn did, counted. */
function toCounts(context: TurnContext): CaptureTurnCounts {
  const checks = context.spans.filter(
    ({ verificationCategory }) => verificationCategory !== null,
  );
  return {
    spans: context.spans.length,
    changesLanded: context.changes.filter(({ status }) =>
      CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(status),
    ).length,
    changesRejected: context.changes.filter(
      ({ status }) => status === CodeChangeStatus.Rejected,
    ).length,
    checks: checks.length,
    checksFailed: checks.filter(
      ({ outcome }) => outcome === AgentSpanOutcome.Failed,
    ).length,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every index is built once, so a long session filters in one pass over its turns.
/** A view's turns, top-level and sub-agent, that pass a filter, oldest first, from a cursor on. */
export function listTurns({
  view,
  filter,
  cursor,
  limit,
}: ListTurnsInput): CaptureQueryResult<CaptureTurnPage> {
  const intents = listTurnIntents(view);
  if (filter.intents !== null && intents === null) {
    return toCaptureQueryUnavailable(
      CaptureQueryUnavailableReason.NoIntentLabels,
    );
  }
  const sessionId =
    filter.agentSessionKey === null
      ? null
      : toSessionId(view, filter.agentSessionKey);
  const { turns, spans, sessions, codeChanges, humanActions } = view.rows;

  const spansByTurn = Map.groupBy(spans, ({ turnId }) => turnId);
  const changesByTurn = Map.groupBy(codeChanges, ({ turnId }) => turnId);
  const spanById = new Map(spans.map((span) => [span.id, span]));
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const nextStartById = new Map(
    [...Map.groupBy(turns, ({ sessionId: id }) => id).values()].flatMap(
      (sessionTurns) => {
        const ordered = sessionTurns.toSorted(
          (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
        );
        return ordered.map((turn, index): [string, number | null] => [
          turn.id,
          ordered[index + 1]?.startedAt.getTime() ?? null,
        ]);
      },
    ),
  );
  const failedCheckTimesMs = [
    ...spans
      .filter(
        ({ verificationCategory, outcome }) =>
          verificationCategory !== null && outcome === AgentSpanOutcome.Failed,
      )
      .map(({ startedAt }) => startedAt.getTime()),
    ...humanActions
      .filter(
        ({ kind, verificationCategory, exitCode }) =>
          kind === HumanActionKind.TerminalCommand &&
          verificationCategory !== null &&
          exitCode !== null &&
          exitCode !== 0,
      )
      .map(({ startedAt }) => startedAt.getTime()),
  ];

  const matches = turns
    .map(
      (turn): TurnContext => ({
        turn,
        spans: spansByTurn.get(turn.id) ?? [],
        changes: changesByTurn.get(turn.id) ?? [],
        intent: intents?.get(turn.id) ?? null,
        nextStartMs: nextStartById.get(turn.id) ?? null,
        position: {
          atMs: turn.startedAt.getTime(),
          rank: CAPTURE_WINDOW_ROW_KIND_ORDER[CaptureWindowRowKind.Turn],
          id: turn.id,
        },
      }),
    )
    .filter((context) =>
      matchesFilter({ context, filter, sessionId, failedCheckTimesMs }),
    )
    .toSorted((left, right) =>
      compareCaptureQueryPositions(left.position, right.position),
    );

  const start = cursor === null ? null : parseCaptureQueryCursor(cursor);
  const remaining =
    start === null
      ? matches
      : matches.filter(
          ({ position }) => compareCaptureQueryPositions(position, start) >= 0,
        );
  const page = remaining.slice(0, limit);
  const nextMatch = remaining[limit];

  return {
    kind: CaptureQueryResultKind.Available,
    value: {
      items: page.map((context) => {
        const { turn } = context;
        const parentSpanId = sessionById.get(turn.sessionId)?.parentSpanId;
        const parentTurnId =
          parentSpanId === undefined || parentSpanId === null
            ? null
            : (spanById.get(parentSpanId)?.turnId ?? null);
        return {
          key: toCaptureKey({
            kind: CaptureEvidenceKeyKind.Event,
            id: turn.id,
          }),
          sessionKey: toCaptureKey({
            kind: CaptureEvidenceKeyKind.Session,
            id: turn.sessionId,
          }),
          parentTurnKey:
            parentTurnId === null
              ? null
              : toCaptureKey({
                  kind: CaptureEvidenceKeyKind.Event,
                  id: parentTurnId,
                }),
          startedAt: turn.startedAt,
          endedAt: turn.endedAt,
          outcome: turn.outcome,
          intent: context.intent,
          planMode: isPlanMode(turn),
          promptSha256: turn.promptSha256,
          counts: toCounts(context),
          cursor: toCaptureQueryCursor(context.position),
        };
      }),
      nextCursor:
        nextMatch === undefined
          ? null
          : toCaptureQueryCursor(nextMatch.position),
      totalCount: matches.length,
    },
  };
}
