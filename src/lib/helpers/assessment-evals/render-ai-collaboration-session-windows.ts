import {
  ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION,
  ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS,
  ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS,
} from "@/lib/constants/assessment-evals";
import { groupReasoningChunksIntoWindows } from "@/lib/helpers/assessment-evals/group-reasoning-chunks-into-windows";
import { buildReasoningSlice } from "@/lib/helpers/workbench/build-reasoning-slice";
import type {
  AiCollaborationSessionRender,
  AiCollaborationSessionRows,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_SEPARATOR = "\n";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The time the slice gave a rendered line, found by the line's key. */
function readLineTime(refIndex: ReadonlyMap<string, string>, key: string): string {
  const iso = refIndex.get(key);
  if (iso === undefined) throw new Error(`Window key ${key} names no rendered line`);
  return iso;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A window runs from its first line up to the next window's first line, so its
// bounds let a later step read and render just that stretch of the session.
/** Render a whole session into windows, each with the bounds and size to re-render it from. */
export function renderAiCollaborationSessionWindows({
  events,
  messages,
}: AiCollaborationSessionRows): AiCollaborationSessionRender {
  const slice = buildReasoningSlice({
    events,
    messages,
    chunkMaxChars: ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS,
  });
  const group = groupReasoningChunksIntoWindows({
    chunks: slice.chunks,
    windowMaxChars: ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS,
    maxWindows: ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION,
  });

  return {
    ...group,
    bounds: group.windows.map((window) => ({
      key: window.key,
      startAt: readLineTime(slice.refIndex, window.key),
      endKey: window.nextKey,
      endAt: window.nextKey === null ? null : readLineTime(slice.refIndex, window.nextKey),
      lineCount: window.text.split(LINE_SEPARATOR).length,
      charCount: window.text.length,
      continuesTurn: window.continuesTurn,
    })),
  };
}
