import { CodeEditStatus } from "@/lib/enums/harness";
import type {
  CodeEditChanges,
  CodeEditState,
  CodeEditUpsert,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MergeCodeEditInput = {
  existing: CodeEditState;
  incoming: CodeEditUpsert;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Rejected is only ever inferred, by the turn-end sweep, so an observed outcome
// outranks it; the observed outcomes are final and never replace one another.
const STATUS_RANK: Record<CodeEditStatus, number> = {
  [CodeEditStatus.Proposed]: 0,
  [CodeEditStatus.Rejected]: 1,
  [CodeEditStatus.Applied]: 2,
  [CodeEditStatus.Modified]: 2,
  [CodeEditStatus.Failed]: 2,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// PreToolUse rides an async hook, so it may land after its own PostToolUse: a late
// proposal only fills what the outcome lacks and never moves the status back.
/** The columns an incoming hook's edit writes onto its existing ledger row, or null for none. */
export function mergeCodeEdit({
  existing,
  incoming,
}: MergeCodeEditInput): CodeEditChanges | null {
  if (incoming.status === CodeEditStatus.Proposed) {
    const changes: CodeEditChanges = {
      ...(existing.proposedAt === null ? { proposedAt: incoming.proposedAt } : {}),
      // The proposal as the agent sent it outranks one read back off the result,
      // whose input may already carry the candidate's change.
      ...(existing.status === CodeEditStatus.Modified && incoming.patch !== ""
        ? { proposedPatch: incoming.patch }
        : {}),
    };
    return Object.keys(changes).length === 0 ? null : changes;
  }

  if (STATUS_RANK[incoming.status] <= STATUS_RANK[existing.status]) return null;

  // An outcome replaces the proposal's diff with what landed; a modified edit
  // keeps the proposal the row already holds alongside it.
  const heldProposal = existing.patch === "" ? null : existing.patch;
  return {
    status: incoming.status,
    resolvedAt: incoming.resolvedAt,
    beforeSha256: incoming.beforeSha256,
    afterSha256: incoming.afterSha256,
    patch: incoming.patch,
    patchTruncated: incoming.patchTruncated,
    linesAdded: incoming.linesAdded,
    linesRemoved: incoming.linesRemoved,
    proposedPatch:
      incoming.status === CodeEditStatus.Modified
        ? (heldProposal ?? incoming.proposedPatch)
        : null,
    ...(incoming.promptId === null ? {} : { promptId: incoming.promptId }),
  };
}
