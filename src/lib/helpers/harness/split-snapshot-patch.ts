import { parsePatch } from "diff";
import { toGitDiffPath } from "@/lib/helpers/common/to-git-diff-path";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { SnapshotFileDiff } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SplitSnapshotPatchInput = {
  /** `git diff-tree -p -M` output between the window's two trees. */
  patch: string;
  /** Whether the script cut the patch at its byte cap, mid-file. */
  truncated: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FILE_HEADER_SEPARATOR = "\ndiff --git ";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A truncated patch ends mid-file, so that file is dropped rather than parsed as
// a hunk with the wrong line count. Binary files and pure renames carry no hunks.
/** Split a snapshot's working-tree diff into per-file diffs with credential files dropped. */
export function splitSnapshotPatch({
  patch,
  truncated,
}: SplitSnapshotPatchInput): SnapshotFileDiff[] {
  const completePatch = truncated
    ? patch.slice(0, Math.max(patch.lastIndexOf(FILE_HEADER_SEPARATOR) + 1, 0))
    : patch;
  if (completePatch.trim() === "") return [];

  return parsePatch(completePatch).flatMap((file) => {
    const oldPath = toGitDiffPath(file.oldFileName);
    const newPath = toGitDiffPath(file.newFileName);
    const path = newPath ?? oldPath;
    if (path === null || file.hunks.length === 0) return [];
    if (isSensitiveFilePath(path) || isSensitiveFilePath(oldPath)) return [];

    return [
      {
        path: redactSecrets(path),
        previousPath:
          oldPath !== null && newPath !== null && oldPath !== newPath
            ? redactSecrets(oldPath)
            : null,
        hunks: file.hunks.map((hunk) => ({
          ...hunk,
          lines: hunk.lines.map(redactSecrets),
        })),
      },
    ];
  });
}
