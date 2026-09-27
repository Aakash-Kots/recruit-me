import { inArray } from "drizzle-orm";
import { listVisibleAssessmentEvals } from "@/lib/helpers/assessment-evals/list-visible-assessment-evals";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toEvalCellSummaries } from "@/lib/helpers/assessment-evals/to-eval-cell-summaries";
import { buildRoleGridRows } from "@/lib/helpers/roles/build-role-grid-rows";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import type { RoleGrid } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { readLatestEvalRunsByAssessmentId } from "@/server/services/assessment-evals/helpers";
import { loadRoleCandidates } from "@/server/services/roles/load-role-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleGridInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Eval cells are read for collected assessments only, since nothing runs before
// submission. Each cell lists that assessment's own visible evals, so an eval
// switched off for one assessment never shows as a blank for it.
/** A role's page as a candidate × assessment grid, with eval scores on collected assessments. */
export async function loadRoleGrid({
  organizationId,
  actorUserId,
  roleId,
  database = dbRead,
}: LoadRoleGridInput): Promise<RoleGrid> {
  const { role, roleAssessments, candidates } = await loadRoleCandidates({
    organizationId,
    actorUserId,
    roleId,
    database,
  });

  const collectedIds = candidates.flatMap((candidate) =>
    candidate.assessments
      .filter((entry) => entry.milestones.submittedAt !== null)
      .map((entry) => entry.id),
  );
  const [evalRows, runsByAssessmentId] = await Promise.all([
    collectedIds.length === 0
      ? Promise.resolve([])
      : database
          .select({ id: assessment.id, evals: assessment.evals })
          .from(assessment)
          .where(inArray(assessment.id, collectedIds)),
    readLatestEvalRunsByAssessmentId({ assessmentIds: collectedIds, database }),
  ]);

  const evalsByAssessmentId = new Map<string, EvalCellSummary[]>(
    evalRows.map((row) => {
      const visible = listVisibleAssessmentEvals(toAssessmentEvals(row.evals));
      return [
        row.id,
        toEvalCellSummaries({
          columns: visible,
          visible,
          runs: runsByAssessmentId.get(row.id) ?? [],
        }),
      ];
    }),
  );

  return {
    role,
    roleAssessments,
    candidates: buildRoleGridRows({ roleAssessments, candidates, evalsByAssessmentId }),
  };
}
