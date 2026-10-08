import { parsePatch } from "diff";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import type {
  CodeChangeOrderFields,
  PatchHunkLines,
  PatchReadabilityFields,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An undated change sorts first; the id breaks ties so every walk agrees.
/** Order code changes by when they resolved, else were proposed, then by id. */
export function compareCodeChangeOrder(
  left: CodeChangeOrderFields,
  right: CodeChangeOrderFields,
): number {
  return (
    (left.resolvedAt ?? left.proposedAt ?? new Date(0)).getTime() -
      (right.resolvedAt ?? right.proposedAt ?? new Date(0)).getTime() ||
    (left.id < right.id ? -1 : 1)
  );
}

// A truncated or sensitive change stores the empty patch, so its lines are unknown.
/** Whether a change's stored patch holds its real hunks. */
export function isPatchReadable({
  patchTruncated,
  path,
}: PatchReadabilityFields): boolean {
  return !patchTruncated && !isSensitiveFilePath(path);
}

/** Each hunk of a stored unified diff as its added and removed lines; none for an empty patch. */
export function toPatchHunkLines(patch: string): PatchHunkLines[] {
  if (patch.trim() === "") return [];
  return parsePatch(patch).flatMap((file) =>
    file.hunks.map((hunk) => ({
      added: hunk.lines
        .filter((line) => line.startsWith("+"))
        .map((line) => line.slice(1)),
      removed: hunk.lines
        .filter((line) => line.startsWith("-"))
        .map((line) => line.slice(1)),
    })),
  );
}
