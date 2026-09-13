// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Lowercases and trims an email so lookups, sends, and rate limits agree on identity. */
export function normalizeEmailAddress(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}
