import type {
  DiffRoleAssessmentOrderInput,
  RoleAssessmentOrderDiff,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Positions are the list index, rewritten whole on every save. A kept row is
// only updated when its position moved; ids the role does not hold are ignored.
/** The removals and position updates that turn a role's active assessments into the next order. */
export function diffRoleAssessmentOrder({
  current,
  nextIds,
}: DiffRoleAssessmentOrderInput): RoleAssessmentOrderDiff {
  const currentById = new Map(current.map((row) => [row.id, row]));
  const kept = new Set(nextIds);

  return {
    removes: current.filter((row) => !kept.has(row.id)).map((row) => row.id),
    updates: nextIds
      .filter((id) => currentById.has(id))
      .flatMap((id, position) =>
        currentById.get(id)?.position === position ? [] : [{ id, position }],
      ),
  };
}
