import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { splitRoleCandidatesBySent } from "@/lib/helpers/roles/split-role-candidates-by-sent";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { RoleGridCandidate, RoleGridCell } from "@/lib/types/roles";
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

function candidateWith(
  roleCandidateId: string,
  cells: RoleGridCell[],
): RoleGridCandidate {
  return { ...buildRoleCandidate({ roleCandidateId }), cells };
}

function idsOf(candidates: RoleGridCandidate[]): string[] {
  return candidates.map((entry) => entry.roleCandidateId);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitRoleCandidatesBySent", () => {
  test("puts anyone with an attempt at the assessment in sent, whatever its status, and keeps the order", () => {
    const candidates = [
      candidateWith("rc-1", [cellFor("ra-a", null)]),
      candidateWith("rc-2", [
        cellFor(
          "ra-a",
          buildCohortAssessment({ status: AssessmentStatus.Declined }),
        ),
      ]),
      candidateWith("rc-3", [cellFor("ra-a", null)]),
      candidateWith("rc-4", [
        cellFor(
          "ra-a",
          buildCohortAssessment({ status: AssessmentStatus.InProgress }),
        ),
      ]),
    ];

    const split = splitRoleCandidatesBySent({
      candidates,
      roleAssessmentId: "ra-a",
    });

    expect(idsOf(split.sent)).toEqual(["rc-2", "rc-4"]);
    expect(idsOf(split.notSent)).toEqual(["rc-1", "rc-3"]);
  });

  test("ignores attempts at other assessments and treats a missing cell as not sent", () => {
    const candidates = [
      candidateWith("rc-1", [
        cellFor("ra-a", null),
        cellFor(
          "ra-b",
          buildCohortAssessment({ status: AssessmentStatus.Invited }),
        ),
      ]),
      candidateWith("rc-2", []),
    ];

    const split = splitRoleCandidatesBySent({
      candidates,
      roleAssessmentId: "ra-a",
    });

    expect(split.sent).toEqual([]);
    expect(idsOf(split.notSent)).toEqual(["rc-1", "rc-2"]);
  });

  test("leaves the input array untouched", () => {
    const candidates = [
      candidateWith("rc-1", [cellFor("ra-a", null)]),
      candidateWith("rc-2", [
        cellFor(
          "ra-a",
          buildCohortAssessment({ status: AssessmentStatus.Invited }),
        ),
      ]),
    ];
    const before = idsOf(candidates);

    splitRoleCandidatesBySent({ candidates, roleAssessmentId: "ra-a" });

    expect(idsOf(candidates)).toEqual(before);
  });
});
