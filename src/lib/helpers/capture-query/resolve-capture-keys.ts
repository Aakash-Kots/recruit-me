import { CAPTURE_EVIDENCE_LINE_INCLUDE } from "@/lib/constants/capture";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  CaptureEvidenceKeyKind,
  CaptureEvidenceResolutionKind,
  CaptureWindowRowKind,
  type CaptureViewSourceKind,
} from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { listObservationItems } from "@/lib/helpers/capture-query/list-observation-items";
import { listTurnIntents } from "@/lib/helpers/capture-query/list-turn-intents";
import { toCaptureRowLines } from "@/lib/helpers/capture-query/to-capture-row-lines";
import type { CaptureBodyContents } from "@/lib/types/capture";
import type {
  CaptureEvidenceRef,
  CaptureEvidenceResolution,
  CaptureObservationWindow,
  CaptureResolvableWindowRow,
  CaptureView,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveCaptureKeysInput = {
  view: CaptureView;
  refs: readonly CaptureEvidenceRef[];
  /** The window row each ref names, from `findCaptureKeyRows`. */
  rows: ReadonlyMap<string, CaptureResolvableWindowRow>;
  /** The bodies the rows' lines preview; a missing one renders as unavailable. */
  bodies: CaptureBodyContents;
};

type ToSessionEvidenceInput = {
  view: CaptureView;
  key: string;
  sessionId: string;
};

type ToRowEvidenceInput = {
  key: string;
  windowRow: CaptureResolvableWindowRow;
  foundIn: CaptureViewSourceKind;
  line: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An `S:` key's session with the turn that launched it and how many turns it ran. */
function toSessionEvidence({
  view,
  key,
  sessionId,
}: ToSessionEvidenceInput): CaptureEvidenceResolution {
  const session = view.rows.sessions.find(({ id }) => id === sessionId);
  if (session === undefined) {
    return { kind: CaptureEvidenceResolutionKind.Missing, key };
  }
  const parentTurnId =
    session.parentSpanId === null
      ? null
      : (view.rows.spans.find(({ id }) => id === session.parentSpanId)
          ?.turnId ?? null);
  return {
    kind: CaptureEvidenceResolutionKind.Session,
    key,
    foundIn: view.origin.kind,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    provider: session.provider,
    subagentType: session.subagentType,
    parentTurnKey:
      parentTurnId === null
        ? null
        : toCaptureKey({
            kind: CaptureEvidenceKeyKind.Event,
            id: parentTurnId,
          }),
    turnCount: view.rows.turns.filter((turn) => turn.sessionId === sessionId)
      .length,
  };
}

/** A window row's resolution, tagged by what the row is. */
function toRowEvidence({
  key,
  windowRow,
  foundIn,
  line,
}: ToRowEvidenceInput): CaptureEvidenceResolution {
  const found = {
    key,
    foundIn,
    startedAt: windowRow.startedAt,
    endedAt: windowRow.endedAt,
    line,
  };
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
      return { kind: CaptureEvidenceResolutionKind.Turn, ...found };
    case CaptureWindowRowKind.Span:
      return { kind: CaptureEvidenceResolutionKind.Span, ...found };
    case CaptureWindowRowKind.HumanAction:
      return { kind: CaptureEvidenceResolutionKind.HumanAction, ...found };
    case CaptureWindowRowKind.MediaCoverage:
      return { kind: CaptureEvidenceResolutionKind.Media, ...found };
    case CaptureWindowRowKind.CodeChange: {
      const { turnId } = windowRow.row;
      return {
        kind: CaptureEvidenceResolutionKind.CodeChange,
        ...found,
        turnKey:
          turnId === null
            ? null
            : toCaptureKey({ kind: CaptureEvidenceKeyKind.Event, id: turnId }),
      };
    }
    case CaptureWindowRowKind.ObservationStep:
    case CaptureWindowRowKind.ObservationUnhookedAgent:
    case CaptureWindowRowKind.ObservationSaidAloud:
      return {
        kind: CaptureEvidenceResolutionKind.Observation,
        ...found,
        item: windowRow.row.item,
        watchAt: windowRow.startedAt,
      };
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A watched window isn't a window row, so its `O:` key is read from the items.
/** What each capture evidence ref names in a view, in ref order; one with no row is missing. */
export function resolveCaptureKeys({
  view,
  refs,
  rows,
  bodies,
}: ResolveCaptureKeysInput): CaptureEvidenceResolution[] {
  const intents = listTurnIntents(view);
  const windows = new Map(
    listObservationItems(view).flatMap(
      (item): [string, CaptureObservationWindow][] =>
        item.item === RecordingObservationItem.Window ? [[item.id, item]] : [],
    ),
  );

  return refs.map((ref): CaptureEvidenceResolution => {
    const key = toCaptureKey(ref);
    if (ref.kind === CaptureEvidenceKeyKind.Session) {
      return toSessionEvidence({ view, key, sessionId: ref.id });
    }
    const windowRow = rows.get(key);
    if (windowRow !== undefined) {
      const lines = toCaptureRowLines({
        windowRow,
        bodies,
        include: CAPTURE_EVIDENCE_LINE_INCLUDE,
        intents,
      });
      return toRowEvidence({
        key,
        windowRow,
        foundIn: view.origin.kind,
        line: lines.join(" · "),
      });
    }
    const window =
      ref.kind === CaptureEvidenceKeyKind.Observation
        ? windows.get(ref.id)
        : undefined;
    if (window === undefined) {
      return { kind: CaptureEvidenceResolutionKind.Missing, key };
    }
    return {
      kind: CaptureEvidenceResolutionKind.Observation,
      key,
      foundIn: view.origin.kind,
      startedAt: window.rangeStart,
      endedAt: window.rangeEnd,
      item: window.item,
      line: `screen window ${window.outcome}`,
      watchAt: window.rangeStart,
    };
  });
}
