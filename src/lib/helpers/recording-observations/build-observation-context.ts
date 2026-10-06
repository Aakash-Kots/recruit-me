import {
  RECORDING_OBSERVATION_BRIEF_CHARS,
  RECORDING_OBSERVATION_CONTEXT_CHARS,
} from "@/lib/constants/recording-observations";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { renderCaptureRows } from "@/lib/helpers/capture-query/render-capture-rows";
import { toCaptureWindowRowKey } from "@/lib/helpers/capture-query/to-capture-window-row-key";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import { toClipTimeLabel } from "@/lib/helpers/recording-observations/to-clip-time-label";
import type { CaptureBodyContents } from "@/lib/types/capture";
import type { CaptureWindowRow } from "@/lib/types/capture-query";
import type {
  RecordingObservationBrief,
  RecordingObservationWindow,
  RecordingObservationWindowContext,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildObservationContextInput = {
  window: RecordingObservationWindow;
  brief: RecordingObservationBrief;
  /** The capture rows overlapping the window, in time order. */
  rows: readonly CaptureWindowRow[];
  bodies: CaptureBodyContents;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_ROWS = "none";

const CAPTURE_TAGS_CHARS = "<capture>\n\n</capture>\n".length;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every time is clip-relative, so the model and the normaliser share one frame;
// the brief always fits, and only capture rows are cut.
/** One window's brief and capture rows as its observation call reads them, with the turn keys it may cite. */
export function buildObservationContext({
  window,
  brief,
  rows,
  bodies,
}: BuildObservationContextInput): RecordingObservationWindowContext {
  const body = brief.body.trim();
  const briefBlock = [
    "<brief>",
    escapeTagDelimiters(brief.title.trim()),
    escapeTagDelimiters(
      body.length <= RECORDING_OBSERVATION_BRIEF_CHARS
        ? body
        : `${body.slice(0, RECORDING_OBSERVATION_BRIEF_CHARS)}…`,
    ),
    "</brief>",
  ].join("\n");

  const rendered = renderCaptureRows({
    rows,
    bodies,
    budgetChars:
      RECORDING_OBSERVATION_CONTEXT_CHARS -
      briefBlock.length -
      CAPTURE_TAGS_CHARS,
    toTimeLabel: (at) => toClipTimeLabel({ clips: window.clips, at }),
    include: { patches: false, checkOutput: false },
    intents: null,
  });
  const captureBlock = [
    "<capture>",
    rendered.text.length === 0 ? NO_ROWS : rendered.text,
    "</capture>",
  ].join("\n");

  return {
    contextText: [briefBlock, captureBlock].join("\n"),
    contextTurnKeys: rows
      .slice(0, rendered.keptRowCount)
      .flatMap((windowRow) =>
        windowRow.kind === CaptureWindowRowKind.Turn
          ? [toCaptureWindowRowKey(windowRow)]
          : [],
      ),
  };
}
