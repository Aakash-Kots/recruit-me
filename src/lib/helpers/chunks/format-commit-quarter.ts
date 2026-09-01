// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Render a `2023-Q1` cluster key as the `Q1 2023` a chunk header reads. */
export function formatCommitQuarter(windowKey: string): string {
  const [year, quarter] = windowKey.split("-");
  return year && quarter ? `${quarter} ${year}` : windowKey;
}
