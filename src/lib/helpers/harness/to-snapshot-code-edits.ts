import { HARNESS_SNAPSHOT_NAMESPACE } from "@/lib/constants/harness";
import type { CodeEditOrigin } from "@/lib/enums/harness";
import { toUuidV5 } from "@/lib/helpers/common/to-uuid-v5";
import { toStoredCodeEditPatch } from "@/lib/helpers/harness/to-stored-code-edit-patch";
import type { SnapshotCodeEdit, UnexplainedFileDiff } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToSnapshotCodeEditsInput = {
  files: UnexplainedFileDiff[];
  origin: CodeEditOrigin;
  /** Every field naming the window, so a redelivered upload derives the same row ids. */
  windowKey: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Map a snapshot window's unexplained file diffs to one edit-ledger row per file. */
export function toSnapshotCodeEdits({
  files,
  origin,
  windowKey,
}: ToSnapshotCodeEditsInput): Promise<SnapshotCodeEdit[]> {
  return Promise.all(
    files.map(async (file) => {
      const stored = toStoredCodeEditPatch({
        oldFileName: file.previousPath ?? file.path,
        newFileName: file.path,
        oldHeader: undefined,
        newHeader: undefined,
        hunks: file.hunks,
      });
      return {
        clientEditId: await toUuidV5({
          namespace: HARNESS_SNAPSHOT_NAMESPACE,
          name: `${windowKey}|${file.path}`,
        }),
        origin,
        path: file.path,
        patch: stored.patch,
        patchTruncated: stored.truncated,
        linesAdded: file.linesAdded,
        linesRemoved: file.linesRemoved,
      };
    }),
  );
}
