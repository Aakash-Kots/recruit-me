import { PipelineLeadSort } from "@/lib/enums/pipelines";
import type {
  ListPipelineLeadRowsInput,
  PipelineLeadRow,
} from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rows start in stage order with each stage's service order (longest-waiting
// first), and every sort is stable over that, so ties keep the board's reading.
/** A board flattened into List view rows, ordered by the chosen sort. */
export function listPipelineLeadRows({
  stages,
  sort,
}: ListPipelineLeadRowsInput): PipelineLeadRow[] {
  const rows = stages.flatMap(({ leads, ...stage }, index) =>
    leads.map(
      (lead): PipelineLeadRow => ({
        lead,
        stage,
        stageIndex: index + 1,
        stageCount: stages.length,
      }),
    ),
  );

  switch (sort) {
    case PipelineLeadSort.StageOrder:
      return rows;
    case PipelineLeadSort.Name:
      return [...rows].sort((left, right) =>
        left.lead.candidate.name.localeCompare(right.lead.candidate.name),
      );
    case PipelineLeadSort.DaysInStage:
      return [...rows].sort(
        (left, right) => right.lead.daysInStage - left.lead.daysInStage,
      );
  }
}
