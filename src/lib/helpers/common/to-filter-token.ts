// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Spaces and commas separate tokens in a filter box, so a multi-word value like
// "Intro call" is written and compared as `intro-call`.
/** Reduce a qualifier value to the form filter box tokens are compared in. */
export function toFilterToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s,]+/g, "-");
}
