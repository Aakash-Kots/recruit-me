import { WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS } from "@/lib/constants/workbench";
import type { TruncatedText } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A head/tail split keeps the start and end, where a tool's signal usually is —
// the command it ran and the error it failed with — dropping the middle.
/** Caps tool output to the transcript budget, keeping its head and tail. */
export function truncateToolOutput(text: string): TruncatedText {
  if (text.length <= WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS) {
    return { text, omittedChars: 0 };
  }
  const keep = WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS;
  const headChars = Math.ceil(keep / 2);
  const tailChars = keep - headChars;
  const omittedChars = text.length - keep;
  const head = text.slice(0, headChars);
  const tail = text.slice(text.length - tailChars);
  return {
    text: `${head}\n…[${omittedChars} characters omitted]…\n${tail}`,
    omittedChars,
  };
}
