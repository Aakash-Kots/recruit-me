// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Casefolded and single-spaced, because PDF text layers wrap mid-sentence and a
// model that reflows a quote onto one line is quoting faithfully.
/** Reduce text to the form quotes are compared in. */
export function toComparableText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}
