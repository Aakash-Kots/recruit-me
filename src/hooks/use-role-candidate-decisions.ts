"use client";

import { setWorkspaceRoleCandidateStatus } from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { RoleGridCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseRoleCandidateDecisionsInput = {
  organizationId: string;
  /** The role's candidates as the server last sent them. */
  candidates: RoleGridCandidate[];
};

type RoleCandidateDecisions = {
  /** The candidates with any decision still being confirmed already applied. */
  candidates: RoleGridCandidate[];
  /** Role candidates whose decision is on screen but not yet confirmed by the server. */
  pendingRoleCandidateIds: ReadonlySet<string>;
  setStatus: (roleCandidateId: string, status: RoleCandidateStatus) => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// A decision is applied on screen first and rolled back on failure: it is almost
// always accepted, and waiting for a round trip to redraw the row reads as a stall.
/** A role's candidates with optimistic accept/reject decisions, and which of them are still pending. */
export function useRoleCandidateDecisions({
  organizationId,
  candidates: serverCandidates,
}: UseRoleCandidateDecisionsInput): RoleCandidateDecisions {
  const { state: candidates, commit } = useOptimisticAction(serverCandidates);

  // A row whose decision on screen differs from the server's is still being confirmed.
  const serverStatuses = new Map(
    serverCandidates.map((entry) => [entry.roleCandidateId, entry.status]),
  );
  const pendingRoleCandidateIds = new Set(
    candidates
      .filter(
        (entry) => entry.status !== serverStatuses.get(entry.roleCandidateId),
      )
      .map((entry) => entry.roleCandidateId),
  );

  function setStatus(roleCandidateId: string, status: RoleCandidateStatus) {
    commit({
      apply: (current) =>
        current.map((entry) =>
          entry.roleCandidateId === roleCandidateId
            ? { ...entry, status, updatedAt: new Date() }
            : entry,
        ),
      action: () =>
        setWorkspaceRoleCandidateStatus({
          organizationId,
          roleCandidateId,
          status,
        }),
    });
  }

  return { candidates, pendingRoleCandidateIds, setStatus };
}
