import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleCategory, RoleStageKind, RoleStatus } from "@/lib/enums/roles";
import { buildCopilotActionRetryPrompt } from "@/lib/helpers/copilot/build-copilot-action-retry-prompt";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CANDIDATE_NAME = "Priya Shah";
const ROLE_NAME = "Backend Engineer";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCopilotActionRetryPrompt", () => {
  test("a stage move names the target stage", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.MoveLeadStage,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        fromStage: { id: "stage_1", name: "Screen" },
        toStage: { id: "stage_2", name: "Take-home" },
      }),
    ).toBe("Move Priya Shah to Take-home on Backend Engineer");
  });

  test("a hiring decision names the new status in lower case", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetLeadStatus,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        stageName: "Onsite",
        fromStatus: LeadStatus.Active,
        toStatus: LeadStatus.Rejected,
      }),
    ).toBe("Mark Priya Shah as rejected on Backend Engineer");
  });

  test("returning a lead to active reads as a reopen", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetLeadStatus,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        stageName: "Onsite",
        fromStatus: LeadStatus.Withdrawn,
        toStatus: LeadStatus.Active,
      }),
    ).toBe("Reopen Priya Shah on Backend Engineer");
  });

  test("a note carries its body", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.AddLeadNote,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        body: "Strong on systems design.",
      }),
    ).toBe(
      "Add a note on Priya Shah for Backend Engineer: Strong on systems design.",
    );
  });

  test("a new role names the role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CreateRole,
        name: "Staff Designer",
        description: null,
        category: RoleCategory.Design,
        categoryGuessed: true,
        stageNames: ["Screen", "Portfolio"],
      }),
    ).toBe("Create a Staff Designer role");
  });

  test("a shortlist names the candidate and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.ShortlistCandidate,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        firstStageName: "Screen",
        otherLeads: [],
      }),
    ).toBe("Shortlist Priya Shah into Backend Engineer");
  });

  test("an assessment names the brief", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.IssueAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        briefTitle: "Rate limiter",
        expectedHours: 3,
        expiresInDays: 7,
        dueInDays: null,
        briefDeadlineDays: 5,
        briefTimeLimitMinutes: null,
      }),
    ).toBe(
      "Send Priya Shah the Rate limiter assessment for Backend Engineer",
    );
  });

  test("a role edit lists each change it makes", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.UpdateRole,
        roleName: "Designer",
        name: { from: "Designer", to: "Product Designer" },
        description: { from: "Owns the design system", to: null },
        category: { from: RoleCategory.Design, to: RoleCategory.Product },
        status: { from: RoleStatus.Open, to: RoleStatus.Closed },
      }),
    ).toBe(
      "On the Designer role: rename it Product Designer, clear its description, file it under Product, close it",
    );
  });

  test("a stage edit lists the new order and where removed stages' leads go", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.EditRoleStages,
        roleName: ROLE_NAME,
        before: [
          { id: "stage_1", name: "Screen", kind: RoleStageKind.Screening },
          { id: "stage_2", name: "Final interview", kind: RoleStageKind.Custom },
        ],
        after: [
          { id: "stage_1", name: "Screen", kind: RoleStageKind.Screening },
          { id: null, name: "Take-home", kind: RoleStageKind.Assessment },
        ],
        removals: [
          {
            stage: { id: "stage_2", name: "Final interview" },
            leadCount: 2,
            movesTo: { id: "stage_1", name: "Screen" },
          },
        ],
      }),
    ).toBe(
      "Set the Backend Engineer role's stages to Screen → Take-home, and move the leads in Final interview to Screen",
    );
  });

  test("a cancel names the candidate, brief and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CancelAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        briefTitle: "Rate limiter",
        fromStatus: AssessmentStatus.InProgress,
        freezesRepository: true,
      }),
    ).toBe("Cancel Priya Shah's Rate limiter assessment for Backend Engineer");
  });

  test("a completion names the stage the lead moves to", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CompleteAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        briefTitle: "Rate limiter",
        fromStage: { id: "stage_1", name: "Take-home" },
        toStage: { id: "stage_2", name: "Onsite" },
      }),
    ).toBe(
      "Mark Priya Shah's Rate limiter assessment for Backend Engineer complete and move them to Onsite",
    );
  });
});
