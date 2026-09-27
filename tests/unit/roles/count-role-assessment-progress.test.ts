import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import type { RoleGridCandidate, RoleGridCell } from "@/lib/types/roles";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";
import { buildRoleCandidate } from "./_build-role-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function cellFor(
  roleAssessmentId: string,
  assessment: AssessmentSummary | null,
): RoleGridCell {
  return { roleAssessmentId, assessment, evals: [] };
}

function candidateWith(cells: RoleGridCell[]): RoleGridCandidate {
  return { ...buildRoleCandidate(), cells };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("countRoleAssessmentProgress", () => {
  test("counts sent, open and submitted off each candidate's cell for the role assessment", () => {
    const submittedAt = new Date("2026-09-03T00:00:00Z");
    const candidates = [
      candidateWith([cellFor("ra-a", buildCohortAssessment({ status: AssessmentStatus.InProgress }))]),
      candidateWith([
        cellFor(
          "ra-a",
          buildCohortAssessment({ status: AssessmentStatus.Completed, milestones: { submittedAt } }),
        ),
      ]),
      candidateWith([cellFor("ra-a", buildCohortAssessment({ status: AssessmentStatus.Declined }))]),
      candidateWith([cellFor("ra-a", null)]),
    ];

    expect(countRoleAssessmentProgress({ candidates, roleAssessmentId: "ra-a" })).toEqual({
      sentCount: 3,
      openCount: 1,
      submittedCount: 1,
    });
  });

  test("ignores cells of other role assessments", () => {
    const candidates = [
      candidateWith([
        cellFor("ra-a", null),
        cellFor("ra-b", buildCohortAssessment({ status: AssessmentStatus.Invited })),
      ]),
    ];

    expect(countRoleAssessmentProgress({ candidates, roleAssessmentId: "ra-a" })).toEqual({
      sentCount: 0,
      openCount: 0,
      submittedCount: 0,
    });
  });
});
