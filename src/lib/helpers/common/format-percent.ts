// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A 0–1 fraction as a whole percentage, e.g. `0.456` → `46%`. */
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
