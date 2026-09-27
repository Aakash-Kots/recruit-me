import { ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS } from "@/lib/constants/assessment-evals";
import { readReasoningLineKey } from "@/lib/helpers/assessment-evals/read-reasoning-line-key";
import { buildReasoningSlice } from "@/lib/helpers/workbench/build-reasoning-slice";
import type {
  ReasoningWindow,
  RenderReasoningWindowInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_SEPARATOR = "\n";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The rows read are an unbroken stretch of the session, so the lines from the window's
// key to the next window's render as the full load did. Null when they miss the bounds.
/** Render one window from just the rows its bounds cover, or null when it no longer matches them. */
export function renderReasoningWindow({
  agentSessionId,
  events,
  messages,
  watermark,
  bounds,
}: RenderReasoningWindowInput): ReasoningWindow | null {
  const slice = buildReasoningSlice({
    events,
    messages,
    chunkMaxChars: ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS,
    toolTranscriptSessionIds: new Set(watermark.hasTranscriptToolCalls ? [agentSessionId] : []),
  });
  const lines = slice.chunks.flatMap((chunk) => chunk.text.split(LINE_SEPARATOR));
  const keys = lines.map(readReasoningLineKey);

  const start = keys.indexOf(bounds.key);
  const end = bounds.endKey === null ? lines.length : keys.indexOf(bounds.endKey);
  if (start === -1 || end < start) return null;

  const windowLines = lines.slice(start, end);
  const text = windowLines.join(LINE_SEPARATOR);
  if (windowLines.length !== bounds.lineCount || text.length !== bounds.charCount) return null;

  return {
    key: bounds.key,
    text,
    shownKeys: new Set(keys.slice(start, end)),
    continuesTurn: bounds.continuesTurn,
    nextKey: bounds.endKey,
  };
}
