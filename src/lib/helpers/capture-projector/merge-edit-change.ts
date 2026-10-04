import { CodeChangeStatus } from "@/lib/enums/capture";
import type { ObservedEditChange } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MergeEditChangeInput = {
  existing: ObservedEditChange;
  incoming: ObservedEditChange;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Rejected is only ever inferred, at the turn's close, so an observed outcome
// outranks it; the observed outcomes are final and never replace one another.
const STATUS_RANK: Record<CodeChangeStatus, number> = {
  [CodeChangeStatus.Proposed]: 0,
  [CodeChangeStatus.Rejected]: 1,
  [CodeChangeStatus.Applied]: 2,
  [CodeChangeStatus.Modified]: 2,
  [CodeChangeStatus.Failed]: 2,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Copied from src/lib/helpers/harness/merge-code-edit.ts; PR 6 deletes the original.
// PreToolUse rides an async hook, so it may land after its own PostToolUse: a late
// proposal only fills what the outcome lacks and never moves the status back.
/** One tool use's edit change after folding in its next edit hook. */
export function mergeEditChange({
  existing,
  incoming,
}: MergeEditChangeInput): ObservedEditChange {
  if (incoming.status === CodeChangeStatus.Proposed) {
    return {
      ...existing,
      proposedAt: existing.proposedAt ?? incoming.proposedAt,
      // The proposal as the agent sent it outranks one read back off the result,
      // whose input may already carry the candidate's change.
      proposedPatch:
        existing.status === CodeChangeStatus.Modified && incoming.patch !== ""
          ? incoming.patch
          : existing.proposedPatch,
    };
  }

  if (STATUS_RANK[incoming.status] <= STATUS_RANK[existing.status]) {
    return existing;
  }

  // An outcome replaces the proposal's diff with what landed; a modified edit
  // keeps the proposal already held alongside it.
  const heldProposal = existing.patch === "" ? null : existing.patch;
  return {
    ...incoming,
    proposedAt: existing.proposedAt,
    proposedPatch:
      incoming.status === CodeChangeStatus.Modified
        ? (heldProposal ?? incoming.proposedPatch)
        : null,
  };
}
