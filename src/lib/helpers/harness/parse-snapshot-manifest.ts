import { HARNESS_SNAPSHOT_MAX_FILES } from "@/lib/constants/harness";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { SnapshotManifestFile } from "@/lib/schemas";
import type { ParsedSnapshotManifest } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `:mode mode sha sha status` then the path, NUL-terminated; a rename or copy
// names its source path first. Sticky, so parsing stops at the first gap.
const MANIFEST_RECORD =
  /:(\d{6}) (\d{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) (?:[RC]\d*\0([^\0]*)\0|[A-Z]\d*\0)([^\0]*)\0/gy;

const NULL_SHA = /^0+$/;

const GITLINK_MODE = "160000";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSha(sha: string): string | null {
  return NULL_SHA.test(sha) ? null : sha;
}

// A submodule moves a commit pointer, not file content, and a mode flip or a pure
// rename keeps the same bytes, so none of them changed a line.
function toManifestFile(match: RegExpExecArray): SnapshotManifestFile[] {
  const [, srcMode, dstMode, srcSha = "", dstSha = "", source, path = ""] =
    match;
  const previousPath = source ?? null;
  if (srcMode === GITLINK_MODE || dstMode === GITLINK_MODE) return [];
  if (srcSha === dstSha) return [];
  if (isSensitiveFilePath(path) || isSensitiveFilePath(previousPath)) return [];
  return [
    {
      path: redactSecrets(path),
      previousPath: previousPath === null ? null : redactSecrets(previousPath),
      beforeSha: toSha(srcSha),
      afterSha: toSha(dstSha),
    },
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A manifest cut at its byte cap ends mid-record, and that record is dropped.
/** Parse a snapshot's `git diff-tree -r -z --raw` manifest into its changed files, credential files dropped. */
export function parseSnapshotManifest(
  manifest: string,
): ParsedSnapshotManifest {
  const matches = [...manifest.matchAll(MANIFEST_RECORD)];
  const parsedLength = matches.reduce(
    (total, [record]) => total + record.length,
    0,
  );
  const files = matches.flatMap(toManifestFile);
  return {
    files: files.slice(0, HARNESS_SNAPSHOT_MAX_FILES),
    isTruncated:
      parsedLength < manifest.length ||
      files.length > HARNESS_SNAPSHOT_MAX_FILES,
  };
}
