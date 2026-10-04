import type { SnapshotManifestFile } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every file version a snapshot manifest names, before and after, once each. */
export function toManifestFileShas(
  files: readonly SnapshotManifestFile[],
): string[] {
  return [
    ...new Set(
      files.flatMap(({ beforeSha, afterSha }) =>
        [beforeSha, afterSha].filter((sha): sha is string => sha !== null),
      ),
    ),
  ];
}
