// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// UTC rather than the host's zone: the boundary decides which cluster a commit
// belongs to and therefore what gets summarized, so a worker started in another
// zone would re-summarize part of the corpus at real cost.
/** Render a commit date as the `2023-Q1` key its cluster is stored under. */
export function toCommitQuarterKey(date: Date): string {
  return `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
}
