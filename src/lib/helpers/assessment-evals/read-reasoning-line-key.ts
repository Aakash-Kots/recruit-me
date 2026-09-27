// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every slice line opens with its `[key] `, and a line holds no newline, so a
// line's key is read straight off its front.
/** The evidence key a rendered slice line opens with. */
export function readReasoningLineKey(line: string): string {
  return line.slice(1, line.indexOf("] "));
}
