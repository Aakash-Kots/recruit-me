import type {
  BuildRoleBriefColumnsInput,
  RoleBriefColumn,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A detached brief stays as a trailing column while the role still has an
// assessment of it, ordered by when it was first issued on this role, so
// detaching a brief never hides work already done against it.
/** A role's grid columns: attached briefs in the role's order, then detached ones with assessments. */
export function buildRoleBriefColumns({
  attached,
  issued,
  assessments,
}: BuildRoleBriefColumnsInput): RoleBriefColumn[] {
  const attachedIds = new Set(attached.map((brief) => brief.id));
  const firstIssuedAtByBriefId = assessments.reduce(
    (firstIssued, entry) => {
      const invitedAt = entry.milestones.invitedAt.getTime();
      const earliest = firstIssued.get(entry.briefId);
      return earliest === undefined || invitedAt < earliest
        ? firstIssued.set(entry.briefId, invitedAt)
        : firstIssued;
    },
    new Map<string, number>(),
  );

  const detached = issued
    .filter(
      (brief) => !attachedIds.has(brief.id) && firstIssuedAtByBriefId.has(brief.id),
    )
    .toSorted(
      (left, right) =>
        (firstIssuedAtByBriefId.get(left.id) ?? 0) -
        (firstIssuedAtByBriefId.get(right.id) ?? 0),
    );

  return [
    ...attached.map((brief) => ({ brief, isAttached: true })),
    ...detached.map((brief) => ({ brief, isAttached: false })),
  ];
}
