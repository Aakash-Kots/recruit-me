import { RecordingObservationItem } from "@/lib/enums/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { listObservationItems } from "@/lib/helpers/capture-query/list-observation-items";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
} from "@/lib/types/capture";
import type {
  CaptureObservationItem,
  CaptureView,
  CaptureWindowInclude,
  CaptureWindowRow,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCaptureWindowRowsInput = {
  view: CaptureView;
  include: CaptureWindowInclude;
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

// A window item isn't a row: it only decides which stretches were watched.
/** One observation item as a top-level window row, or none for a window item. */
function toObservationWindowRows(
  item: CaptureObservationItem,
): CaptureWindowRow[] {
  const placement = {
    startedAt: item.rangeStart,
    endedAt: item.rangeEnd,
    depth: 0,
  };
  switch (item.item) {
    case RecordingObservationItem.Step:
      return [
        { kind: CaptureWindowRowKind.ObservationStep, row: item, ...placement },
      ];
    case RecordingObservationItem.UnhookedAgent:
      return [
        {
          kind: CaptureWindowRowKind.ObservationUnhookedAgent,
          row: item,
          ...placement,
        },
      ];
    case RecordingObservationItem.SaidAloud:
      return [
        {
          kind: CaptureWindowRowKind.ObservationSaidAloud,
          row: item,
          ...placement,
        },
      ];
    case RecordingObservationItem.Window:
      return [];
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every row of a view tagged and placed, before any range or order is applied. */
export function listCaptureWindowRows({
  view,
  include,
}: ListCaptureWindowRowsInput): CaptureWindowRow[] {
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
    ...(include.observations
      ? listObservationItems(view).flatMap(toObservationWindowRows)
      : []),
  ];
}
