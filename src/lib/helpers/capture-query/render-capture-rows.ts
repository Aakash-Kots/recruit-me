import { CAPTURE_QUERY_WINDOW_MAX_ROWS } from "@/lib/constants/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import {
  toCaptureQueryCursor,
  toCaptureWindowRowPosition,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import {
  countLeadingFitting,
  toFittedChars,
} from "@/lib/helpers/capture-query/count-leading-fitting";
import { toCaptureRowLines } from "@/lib/helpers/capture-query/to-capture-row-lines";
import { toCaptureWindowRowKey } from "@/lib/helpers/capture-query/to-capture-window-row-key";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import type {
  CaptureBodyContents,
  CodeChangeRow,
  PromptIntentLabel,
} from "@/lib/types/capture";
import type {
  CaptureRenderInclude,
  CaptureWindowRow,
  RenderedCaptureRows,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderCaptureRowsInput = {
  rows: readonly CaptureWindowRow[];
  /** The bodies the rows' sha256 columns name; a missing one renders as unavailable. */
  bodies: CaptureBodyContents;
  budgetChars: number;
  toTimeLabel: (at: Date) => string;
  include: CaptureRenderInclude;
  /** Each labelled turn's intent by turn id; null when the view has no labels. */
  intents: ReadonlyMap<string, PromptIntentLabel> | null;
};

type ToPatchLinesInput = {
  change: CodeChangeRow;
  bodies: CaptureBodyContents;
  indent: string;
  budgetChars: number;
};

type RenderedBlock = {
  text: string;
  windowRow: CaptureWindowRow;
};

type PatchedTexts = {
  texts: string[];
  /** What the patches still to come may spend. */
  budgetLeftChars: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INDENT = "  ";

const PATCH_CLIPPED_NOTE = "(patch clipped)";

const PATCH_TRUNCATED_NOTE = "(patch truncated at capture)";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A patch is the one text cut instead of dropped: it ends with a note when it was
// clipped here, and is left out when not even its first line fits.
/** A code change's patch as indented lines within a budget, or none. */
function toPatchLines({
  change,
  bodies,
  indent,
  budgetChars,
}: ToPatchLinesInput): string[] {
  const patch = bodies.get(change.patchSha256);
  if (patch === undefined) return [];
  const lines = patch
    .split("\n")
    .map((line) => `${indent}${escapeTagDelimiters(line)}`);
  const whole = change.patchTruncated
    ? [...lines, `${indent}${PATCH_TRUNCATED_NOTE}`]
    : lines;
  const wholeChars = whole.reduce((sum, line) => sum + toFittedChars(line), 0);
  if (wholeChars <= budgetChars) return whole;

  const clippedNote = `${indent}${PATCH_CLIPPED_NOTE}`;
  const keptCount = countLeadingFitting({
    blocks: lines,
    budgetChars: budgetChars - toFittedChars(clippedNote),
    maxCount: lines.length,
  });
  return keptCount === 0 ? [] : [...lines.slice(0, keptCount), clippedNote];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A row is kept or dropped whole, never cut mid-text, so a later reader never sees
// half a prompt; the omission note is budgeted only once something is dropped.
/** Capture window rows as keyed, indented prompt text within a budget. */
export function renderCaptureRows({
  rows,
  bodies,
  budgetChars,
  toTimeLabel,
  include,
  intents,
}: RenderCaptureRowsInput): RenderedCaptureRows {
  const blocks = rows.map((windowRow): RenderedBlock => {
    const indent = INDENT.repeat(windowRow.depth);
    const [first = "", ...rest] = toCaptureRowLines({
      windowRow,
      bodies,
      include,
      intents,
    });
    const key =
      windowRow.kind === CaptureWindowRowKind.NotWatched
        ? ""
        : `${toCaptureWindowRowKey(windowRow)}  `;
    return {
      windowRow,
      text: [
        `${toTimeLabel(windowRow.startedAt)}  ${indent}${key}${first}`,
        ...rest.map((line) => `${indent}${INDENT}${INDENT}${line}`),
      ].join("\n"),
    };
  });
  const texts = blocks.map(({ text }) => text);

  const allFit =
    countLeadingFitting({
      blocks: texts,
      budgetChars,
      maxCount: CAPTURE_QUERY_WINDOW_MAX_ROWS,
    }) === texts.length;
  const note = allFit ? null : `(${texts.length} later rows omitted)`;
  const noteChars = note === null ? 0 : toFittedChars(note);
  const keptCount = allFit
    ? texts.length
    : countLeadingFitting({
        blocks: texts,
        budgetChars: budgetChars - noteChars,
        maxCount: CAPTURE_QUERY_WINDOW_MAX_ROWS,
      });
  const kept = blocks.slice(0, keptCount);

  const rowChars = kept.reduce((sum, { text }) => sum + toFittedChars(text), 0);
  const withPatches = kept.reduce<PatchedTexts>(
    ({ texts: done, budgetLeftChars }, { text, windowRow }) => {
      if (
        !include.patches ||
        windowRow.kind !== CaptureWindowRowKind.CodeChange
      ) {
        return { texts: [...done, text], budgetLeftChars };
      }
      const patchLines = toPatchLines({
        change: windowRow.row,
        bodies,
        indent: `${INDENT.repeat(windowRow.depth)}${INDENT}${INDENT}`,
        budgetChars: budgetLeftChars,
      });
      return {
        texts: [...done, [text, ...patchLines].join("\n")],
        budgetLeftChars:
          budgetLeftChars -
          patchLines.reduce((sum, line) => sum + toFittedChars(line), 0),
      };
    },
    { texts: [], budgetLeftChars: budgetChars - noteChars - rowChars },
  );

  const firstDropped = rows[keptCount];
  const omittedNote =
    note === null ? null : `(${texts.length - keptCount} later rows omitted)`;
  return {
    text: [
      ...withPatches.texts,
      ...(omittedNote === null ? [] : [omittedNote]),
    ].join("\n"),
    truncated: note !== null,
    keptRowCount: keptCount,
    nextCursor:
      firstDropped === undefined
        ? null
        : toCaptureQueryCursor(toCaptureWindowRowPosition(firstDropped)),
  };
}
