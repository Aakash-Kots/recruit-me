import type {
  DiffRoleBriefsInput,
  RoleBriefsDiff,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Positions are the list index, rewritten whole on every save. A kept row is
// only updated when its position moved.
/** The inserts, deletes and position updates that turn a role's briefs into the next list. */
export function diffRoleBriefs({
  current,
  nextBriefIds,
}: DiffRoleBriefsInput): RoleBriefsDiff {
  const currentByBriefId = new Map(current.map((row) => [row.briefId, row]));
  const nextIds = new Set(nextBriefIds);

  const positioned = nextBriefIds.map((briefId, position) => ({ briefId, position }));

  return {
    inserts: positioned.filter((entry) => !currentByBriefId.has(entry.briefId)),
    deletes: current.filter((row) => !nextIds.has(row.briefId)).map((row) => row.id),
    updates: positioned.flatMap((entry) => {
      const row = currentByBriefId.get(entry.briefId);
      if (row === undefined || row.position === entry.position) return [];
      return [{ id: row.id, position: entry.position }];
    }),
  };
}
