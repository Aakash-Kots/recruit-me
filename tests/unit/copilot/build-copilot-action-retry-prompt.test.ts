import { describe, expect, test } from "vitest";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleCategory } from "@/lib/enums/roles";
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
      }),
    ).toBe(
      "Send Priya Shah the Rate limiter assessment for Backend Engineer",
    );
  });
});
