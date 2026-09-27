import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { countRoleBriefProgress } from "@/lib/helpers/roles/count-role-brief-progress";
import type { RoleGridCandidate, RoleGridCell } from "@/lib/types/roles";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";
import { buildRoleCandidate } from "./_build-role-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function cellFor(briefId: string, assessment: AssessmentSummary | null): RoleGridCell {
  return { briefId, assessment, evals: [] };
}

function candidateWith(cells: RoleGridCell[]): RoleGridCandidate {
  return { ...buildRoleCandidate(), cells };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("countRoleBriefProgress", () => {
  test("counts sent, open and submitted off each candidate's cell for the brief", () => {
    const submittedAt = new Date("2026-09-03T00:00:00Z");
    const candidates = [
      candidateWith([cellFor("brief-a", buildCohortAssessment({ status: AssessmentStatus.InProgress }))]),
      candidateWith([
        cellFor(
          "brief-a",
          buildCohortAssessment({ status: AssessmentStatus.Completed, milestones: { submittedAt } }),
        ),
      ]),
      candidateWith([cellFor("brief-a", buildCohortAssessment({ status: AssessmentStatus.Declined }))]),
      candidateWith([cellFor("brief-a", null)]),
    ];

    expect(countRoleBriefProgress({ candidates, briefId: "brief-a" })).toEqual({
      sentCount: 3,
      openCount: 1,
      submittedCount: 1,
    });
  });

  test("ignores cells of other briefs", () => {
    const candidates = [
      candidateWith([
        cellFor("brief-a", null),
        cellFor("brief-b", buildCohortAssessment({ status: AssessmentStatus.Invited })),
      ]),
    ];

    expect(countRoleBriefProgress({ candidates, briefId: "brief-a" })).toEqual({
      sentCount: 0,
      openCount: 0,
      submittedCount: 0,
    });
  });
});
