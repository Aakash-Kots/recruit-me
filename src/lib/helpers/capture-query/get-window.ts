import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import type {
  CaptureTimeRange,
  CaptureView,
  CaptureWindowRow,
} from "@/lib/types/capture-query";
import type {
  AgentSpanRow,
  AgentTurnRow,
  AgentSessionRow,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GetWindowInput = {
  view: CaptureView;
  range: CaptureTimeRange;
};

type TurnNesting = {
  turnById: ReadonlyMap<string, AgentTurnRow>;
  spanById: ReadonlyMap<string, AgentSpanRow>;
  sessionById: ReadonlyMap<string, AgentSessionRow>;
};

type TurnDepthInput = {
  turnId: string;
  nesting: TurnNesting;
  /** Guards a malformed launch cycle; no real session nests this deep. */
  hopsLeft: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAX_SUBAGENT_DEPTH = 8;

// A turn opens before the spans and changes it holds, so at one instant it comes first.
const KIND_ORDER: Readonly<Record<CaptureWindowRowKind, number>> = {
  [CaptureWindowRowKind.MediaCoverage]: 0,
  [CaptureWindowRowKind.Turn]: 1,
  [CaptureWindowRowKind.Span]: 2,
  [CaptureWindowRowKind.CodeChange]: 3,
  [CaptureWindowRowKind.HumanAction]: 4,
  [CaptureWindowRowKind.Commit]: 5,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A sub-agent's session names the span that launched it, and that span its turn.
/** How many turns a turn sits inside: 0 for a top-level prompt. */
function toTurnDepth({ turnId, nesting, hopsLeft }: TurnDepthInput): number {
  const turn = nesting.turnById.get(turnId);
  const parentSpanId =
    turn === undefined
      ? null
      : (nesting.sessionById.get(turn.sessionId)?.parentSpanId ?? null);
  const parentTurnId =
    parentSpanId === null
      ? null
      : (nesting.spanById.get(parentSpanId)?.turnId ?? null);
  if (parentTurnId === null || hopsLeft === 0) return 0;
  return (
    1 + toTurnDepth({ turnId: parentTurnId, nesting, hopsLeft: hopsLeft - 1 })
  );
}

/** Every L1 row of a view tagged and placed, before the range is applied. */
function toWindowRows(view: CaptureView): CaptureWindowRow[] {
  const { turns, spans, sessions, codeChanges, humanActions, commits } =
    view.rows;
  const nesting: TurnNesting = {
    turnById: new Map(turns.map((turn) => [turn.id, turn])),
    spanById: new Map(spans.map((span) => [span.id, span])),
    sessionById: new Map(sessions.map((session) => [session.id, session])),
  };
  const depthUnder = (turnId: string | null) =>
    turnId === null
      ? 0
      : 1 + toTurnDepth({ turnId, nesting, hopsLeft: MAX_SUBAGENT_DEPTH });

  return [
    ...turns.map(
      (row): CaptureWindowRow => ({
        kind: CaptureWindowRowKind.Turn,
        row,
        startedAt: row.startedAt,
        endedAt: row.endedAt ?? row.startedAt,
        depth: toTurnDepth({
          turnId: row.id,
          nesting,
          hopsLeft: MAX_SUBAGENT_DEPTH,
        }),
      }),
    ),
    ...spans.map(
      (row): CaptureWindowRow => ({
        kind: CaptureWindowRowKind.Span,
        row,
        startedAt: row.startedAt,
        endedAt: row.endedAt ?? row.startedAt,
        depth: depthUnder(row.turnId),
      }),
    ),
    ...codeChanges.flatMap((row): CaptureWindowRow[] => {
      const startedAt = row.proposedAt ?? row.resolvedAt;
      if (startedAt === null) return [];
      return [
        {
          kind: CaptureWindowRowKind.CodeChange,
          row,
          startedAt,
          endedAt: row.resolvedAt ?? startedAt,
          depth: depthUnder(row.turnId),
        },
      ];
    }),
    ...humanActions.map(
      (row): CaptureWindowRow => ({
        kind: CaptureWindowRowKind.HumanAction,
        row,
        startedAt: row.startedAt,
        endedAt: row.endedAt ?? row.startedAt,
        depth: 0,
      }),
    ),
    ...commits.map(
      (row): CaptureWindowRow => ({
        kind: CaptureWindowRowKind.Commit,
        row,
        startedAt: row.committedAt,
        endedAt: row.committedAt,
        depth: 0,
      }),
    ),
    ...view.rows.mediaCoverage.map(
      (row): CaptureWindowRow => ({
        kind: CaptureWindowRowKind.MediaCoverage,
        row,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        depth: 0,
      }),
    ),
  ];
}

/** Earlier start first, then a turn before what it holds, then id. */
function compareWindowRows(
  left: CaptureWindowRow,
  right: CaptureWindowRow,
): number {
  return (
    left.startedAt.getTime() - right.startedAt.getTime() ||
    KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
    (left.row.id < right.row.id ? -1 : left.row.id > right.row.id ? 1 : 0)
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Overlap, not containment: a turn that began before the range still explains it.
/** Every L1 row of a view that overlaps a time range, in time order, nested under its turn. */
export function getWindow({ view, range }: GetWindowInput): CaptureWindowRow[] {
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();
  return toWindowRows(view)
    .filter(
      ({ startedAt, endedAt }) =>
        startedAt.getTime() <= toMs && endedAt.getTime() >= fromMs,
    )
    .toSorted(compareWindowRows);
}
