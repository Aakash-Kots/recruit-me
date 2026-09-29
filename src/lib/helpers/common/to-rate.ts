// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A part as a share of its whole, or null when the whole is empty. */
export function toRate(part: number, whole: number): number | null {
  return whole === 0 ? null : part / whole;
}
