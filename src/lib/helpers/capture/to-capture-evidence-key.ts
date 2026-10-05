// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Turns, spans and human actions share the prefix: a resolver looks the id up
// across all three tables.
/** The `E:` evidence key of one L1 turn, span or human action. */
export function toCaptureEvidenceKey(rowId: string): string {
  return `E:${rowId}`;
}
