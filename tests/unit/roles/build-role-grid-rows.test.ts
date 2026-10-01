import { describe, expect, test } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentStatus,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { buildRoleGridRows } from "@/lib/helpers/roles/build-role-grid-rows";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";
import {
  buildRoleAssessment,
  buildRoleCandidate,
} from "./_build-role-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ASSESSMENTS: RoleAssessmentSummary[] = [
  buildRoleAssessment({ id: "ra-a" }),
  buildRoleAssessment({ id: "ra-b" }),
  buildRoleAssessment({ id: "ra-old", status: RoleAssessmentStatus.Archived }),
];

const CODE_EVAL_CELL: EvalCellSummary = {
  eval: AssessmentEval.Code,
  isVisible: true,
  run: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleGridRows", () => {
  test("gives every candidate one cell per role assessment, empty where nothing was sent", () => {
    const sent = buildCohortAssessment({ id: "a-b", roleAssessmentId: "ra-b" });
    const [row] = buildRoleGridRows({
      roleAssessments: ROLE_ASSESSMENTS,
      candidates: [buildRoleCandidate({ assessments: [sent] })],
      evalsByAssessmentId: new Map(),
    });

    expect(row?.cells).toEqual([
      { roleAssessmentId: "ra-a", assessment: null, evals: [] },
      { roleAssessmentId: "ra-b", assessment: sent, evals: [] },
      { roleAssessmentId: "ra-old", assessment: null, evals: [] },
    ]);
  });

  test("ignores an attempt of another role's assessment", () => {
    const otherRoleAttempt = buildCohortAssessment({
      id: "a-other-role",
      roleAssessmentId: "ra-other-role",
    });
    const [row] = buildRoleGridRows({
      roleAssessments: ROLE_ASSESSMENTS,
      candidates: [buildRoleCandidate({ assessments: [otherRoleAttempt] })],
      evalsByAssessmentId: new Map(),
    });

    expect(row?.cells.map((cell) => cell.assessment)).toEqual([
      null,
      null,
      null,
    ]);
  });

  test("shows the latest issued attempt, not the latest updated", () => {
    const resent = buildCohortAssessment({
      id: "a-resent",
      roleAssessmentId: "ra-a",
      status: AssessmentStatus.Invited,
      milestones: { invitedAt: new Date("2026-09-10T00:00:00Z") },
      updatedAt: new Date("2026-09-10T00:00:00Z"),
    });
    const declined = buildCohortAssessment({
      id: "a-declined",
      roleAssessmentId: "ra-a",
      status: AssessmentStatus.Declined,
      milestones: { invitedAt: new Date("2026-09-01T00:00:00Z") },
      updatedAt: new Date("2026-09-20T00:00:00Z"),
    });
    const [row] = buildRoleGridRows({
      roleAssessments: ROLE_ASSESSMENTS,
      candidates: [buildRoleCandidate({ assessments: [declined, resent] })],
      evalsByAssessmentId: new Map(),
    });

    expect(row?.cells[0]?.assessment?.id).toBe("a-resent");
  });

  test("attaches the eval cells of the attempt the cell shows", () => {
    const collected = buildCohortAssessment({
      id: "a-collected",
      roleAssessmentId: "ra-old",
      status: AssessmentStatus.Submitted,
    });
    const [row] = buildRoleGridRows({
      roleAssessments: ROLE_ASSESSMENTS,
      candidates: [buildRoleCandidate({ assessments: [collected] })],
      evalsByAssessmentId: new Map([["a-collected", [CODE_EVAL_CELL]]]),
    });

    expect(row?.cells[2]).toEqual({
      roleAssessmentId: "ra-old",
      assessment: collected,
      evals: [CODE_EVAL_CELL],
    });
  });

  test("keeps the candidate's own fields on the row", () => {
    const candidate = buildRoleCandidate({
      roleCandidateId: "role-candidate-9",
    });
    const [row] = buildRoleGridRows({
      roleAssessments: [],
      candidates: [candidate],
      evalsByAssessmentId: new Map(),
    });

    expect(row).toEqual({ ...candidate, cells: [] });
  });
});
