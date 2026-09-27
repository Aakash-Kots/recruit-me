import { describe, expect, test } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { buildRoleGridRows } from "@/lib/helpers/roles/build-role-grid-rows";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import type { RoleBriefColumn } from "@/lib/types/roles";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";
import { buildRoleBrief, buildRoleCandidate } from "./_build-role-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COLUMNS: RoleBriefColumn[] = [
  { brief: buildRoleBrief({ id: "brief-a" }), isAttached: true },
  { brief: buildRoleBrief({ id: "brief-b" }), isAttached: true },
  { brief: buildRoleBrief({ id: "brief-old" }), isAttached: false },
];

const CODE_QUALITY_CELL: EvalCellSummary = {
  eval: AssessmentEval.CodeQuality,
  isVisible: true,
  run: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleGridRows", () => {
  test("gives every candidate one cell per column, empty where nothing was sent", () => {
    const sent = buildCohortAssessment({ id: "a-b", briefId: "brief-b" });
    const [row] = buildRoleGridRows({
      briefs: COLUMNS,
      candidates: [buildRoleCandidate({ assessments: [sent] })],
      evalsByAssessmentId: new Map(),
    });

    expect(row?.cells).toEqual([
      { briefId: "brief-a", assessment: null, evals: [] },
      { briefId: "brief-b", assessment: sent, evals: [] },
      { briefId: "brief-old", assessment: null, evals: [] },
    ]);
  });

  test("shows the latest issued assessment of a brief, not the latest updated", () => {
    const resent = buildCohortAssessment({
      id: "a-resent",
      briefId: "brief-a",
      status: AssessmentStatus.Invited,
      milestones: { invitedAt: new Date("2026-09-10T00:00:00Z") },
      updatedAt: new Date("2026-09-10T00:00:00Z"),
    });
    const declined = buildCohortAssessment({
      id: "a-declined",
      briefId: "brief-a",
      status: AssessmentStatus.Declined,
      milestones: { invitedAt: new Date("2026-09-01T00:00:00Z") },
      updatedAt: new Date("2026-09-20T00:00:00Z"),
    });
    const [row] = buildRoleGridRows({
      briefs: COLUMNS,
      candidates: [buildRoleCandidate({ assessments: [declined, resent] })],
      evalsByAssessmentId: new Map(),
    });

    expect(row?.cells[0]?.assessment?.id).toBe("a-resent");
  });

  test("attaches the eval cells of the assessment the cell shows", () => {
    const collected = buildCohortAssessment({
      id: "a-collected",
      briefId: "brief-old",
      status: AssessmentStatus.Submitted,
    });
    const [row] = buildRoleGridRows({
      briefs: COLUMNS,
      candidates: [buildRoleCandidate({ assessments: [collected] })],
      evalsByAssessmentId: new Map([["a-collected", [CODE_QUALITY_CELL]]]),
    });

    expect(row?.cells[2]).toEqual({
      briefId: "brief-old",
      assessment: collected,
      evals: [CODE_QUALITY_CELL],
    });
  });

  test("keeps the candidate's own fields on the row", () => {
    const candidate = buildRoleCandidate({ leadId: "lead-9" });
    const [row] = buildRoleGridRows({
      briefs: [],
      candidates: [candidate],
      evalsByAssessmentId: new Map(),
    });

    expect(row).toEqual({ ...candidate, cells: [] });
  });
});
