import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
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
  test("a hiring decision names the new status in lower case", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetLeadStatus,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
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
      }),
    ).toBe("Create a Staff Designer role");
  });

  test("a shortlist names the candidate and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.ShortlistCandidate,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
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

  test("a completion names the candidate, brief and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CompleteAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        briefTitle: "Rate limiter",
      }),
    ).toBe(
      "Mark Priya Shah's Rate limiter assessment for Backend Engineer complete",
    );
  });

  test("a role assessment edit lists only the settings that change", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: ROLE_NAME,
        briefTitle: "Rate limiter",
        settings: {
          from: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          to: {
            ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
            format: AssessmentFormat.Timed,
            timeLimitMinutes: 90,
            enabledEvals: [AssessmentEval.CodeQuality],
          },
        },
      }),
    ).toBe(
      "On the Backend Engineer role's Rate limiter assessment: make it timed, allow 90 minutes, run these evals: Code quality",
    );
  });
});
