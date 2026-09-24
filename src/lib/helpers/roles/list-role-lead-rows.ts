import { RoleLeadSort } from "@/lib/enums/roles";
import type {
  ListRoleLeadRowsInput,
  RoleLeadRow,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rows start in stage order with each stage's service order (longest-waiting
// first), and every sort is stable over that, so ties keep the board's reading.
/** A board flattened into List view rows, ordered by the chosen sort. */
export function listRoleLeadRows({
  stages,
  sort,
}: ListRoleLeadRowsInput): RoleLeadRow[] {
  const rows = stages.flatMap(({ leads, ...stage }, index) =>
    leads.map(
      (lead): RoleLeadRow => ({
        lead,
        stage,
        stageIndex: index + 1,
        stageCount: stages.length,
      }),
    ),
  );

  switch (sort) {
    case RoleLeadSort.StageOrder:
      return rows;
    case RoleLeadSort.Name:
      return [...rows].sort((left, right) =>
        left.lead.candidate.name.localeCompare(right.lead.candidate.name),
      );
    case RoleLeadSort.DaysInStage:
      return [...rows].sort(
        (left, right) => right.lead.daysInStage - left.lead.daysInStage,
      );
  }
}
