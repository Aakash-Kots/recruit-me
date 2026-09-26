import type { DiffHunk } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HUNK_HEADER_PATTERN = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Git omits a count of one, and trails the header with the enclosing function's
// text; neither changes which hunk it is, so both are normalised away.
/** A hunk header's `@@ -a,b +c,d @@` range with omitted counts written as 1, or null if it is not one. */
export function toDiffHunkRange(header: string): string | null {
  const match = HUNK_HEADER_PATTERN.exec(header.trim());
  if (match === null) return null;
  const [, oldStart, oldCount = "1", newStart, newCount = "1"] = match;
  return `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lines before the first header (none, in a GitHub patch) and git's
// "\ No newline at end of file" markers belong to no hunk's code.
/** Split one file's unified-diff patch into its `@@` hunks. */
export function parseDiffHunks(patch: string): DiffHunk[] {
  return patch.split("\n").reduce<DiffHunk[]>((hunks, line) => {
    const range = toDiffHunkRange(line);
    if (range !== null) return [...hunks, { header: line, range, lines: [] }];

    const current = hunks.at(-1);
    if (current === undefined || line.startsWith("\\")) return hunks;
    return [...hunks.slice(0, -1), { ...current, lines: [...current.lines, line] }];
  }, []);
}
