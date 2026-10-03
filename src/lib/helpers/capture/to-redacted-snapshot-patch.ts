import { parsePatch } from "diff";
import { toGitDiffPath } from "@/lib/helpers/common/to-git-diff-path";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { RedactedSnapshotPatch } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToRedactedSnapshotPatchInput = {
  /** `git diff-tree -p -M` output between the window's two trees. */
  patch: string;
  /** Whether the script cut the patch at its byte cap, mid-file. */
  truncated: boolean;
};

type FileChunkPaths = {
  oldPath: string | null;
  newPath: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FILE_HEADER = "diff --git ";

const FILE_HEADER_SEPARATOR = `\n${FILE_HEADER}`;

const NO_PATCH: RedactedSnapshotPatch = { patch: null, parseFailed: false };

const UNPARSEABLE_PATCH: RedactedSnapshotPatch = {
  patch: null,
  parseFailed: true,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Null when the chunk has no readable header, since a file whose path is unknown
// cannot be checked for credentials.
function toFileChunkPaths(chunk: string): FileChunkPaths | null {
  try {
    const [file] = parsePatch(chunk);
    if (!file) return null;
    const paths = {
      oldPath: toGitDiffPath(file.oldFileName),
      newPath: toGitDiffPath(file.newFileName),
    };
    return paths.oldPath === null && paths.newPath === null ? null : paths;
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Redacted as raw per-file text, not re-formatted from the parse, so the binary,
// index, mode and similarity lines git wrote all survive. A truncated patch's
// last file ends mid-hunk and is dropped.
/** Drop credential files from a snapshot patch and redact secrets in what is left. */
export function toRedactedSnapshotPatch({
  patch,
  truncated,
}: ToRedactedSnapshotPatchInput): RedactedSnapshotPatch {
  const completePatch = truncated
    ? patch.slice(0, Math.max(patch.lastIndexOf(FILE_HEADER_SEPARATOR) + 1, 0))
    : patch;
  if (completePatch.trim() === "") return NO_PATCH;
  if (!completePatch.startsWith(FILE_HEADER)) return UNPARSEABLE_PATCH;

  const chunks = completePatch
    .split(FILE_HEADER_SEPARATOR)
    .map((chunk, index) => (index === 0 ? chunk : `${FILE_HEADER}${chunk}`));
  const chunkPaths = chunks.map(toFileChunkPaths);
  if (chunkPaths.some((paths) => paths === null)) return UNPARSEABLE_PATCH;

  const keptChunks = chunks.filter((_, index) => {
    const paths = chunkPaths[index];
    return (
      paths !== null &&
      paths !== undefined &&
      !isSensitiveFilePath(paths.oldPath) &&
      !isSensitiveFilePath(paths.newPath)
    );
  });
  if (keptChunks.length === 0) return NO_PATCH;

  const redacted = keptChunks
    .join("\n")
    .split("\n")
    .map(redactSecrets)
    .join("\n");
  return { patch: redacted, parseFailed: false };
}
