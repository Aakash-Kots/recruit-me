// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Postgres LIKE's default escape character is the backslash, so escaping it first
// keeps the `%` and `_` escapes that follow from being doubled up.
/** Escape `%`, `_` and `\` so user text matches literally inside a LIKE pattern. */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}
