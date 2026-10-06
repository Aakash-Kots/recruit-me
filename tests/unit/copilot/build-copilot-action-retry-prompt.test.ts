import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentFormat,
  AssessmentStatus,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { buildCopilotActionRetryPrompt } from "@/lib/helpers/copilot/build-copilot-action-retry-prompt";
import type { CodeTaskReference } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CANDIDATE_NAME = "Priya Shah";
const ROLE_NAME = "Backend Engineer";

const BUG_FIX_REFERENCE: CodeTaskReference = {
  type: CodeTaskType.BugFix,
  bugs: [
    {
      symptom: "Refunds are applied twice",
      rootCause: "The retry path skips the idempotency key",
      location: "src/refunds.ts",
      reproCommand: "",
    },
  ],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCopilotActionRetryPrompt", () => {
  test("a hiring decision names the new status in lower case", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetRoleCandidateStatus,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        fromStatus: RoleCandidateStatus.Active,
        toStatus: RoleCandidateStatus.Rejected,
      }),
    ).toBe("Mark Priya Shah as rejected on Backend Engineer");
  });

  test("returning a role candidate to active reads as a reopen", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetRoleCandidateStatus,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        fromStatus: RoleCandidateStatus.Withdrawn,
        toStatus: RoleCandidateStatus.Active,
      }),
    ).toBe("Reopen Priya Shah on Backend Engineer");
  });

  test("a note carries its body", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.AddRoleCandidateNote,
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
        otherRoleCandidates: [],
      }),
    ).toBe("Shortlist Priya Shah into Backend Engineer");
  });

  test("an assessment names the role assessment", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.IssueAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        expectedHours: 3,
        expiresInDays: 7,
        dueInDays: null,
        deadlineDays: 5,
        timeLimitMinutes: null,
      }),
    ).toBe("Send Priya Shah the Rate limiter assessment for Backend Engineer");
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

  test("a cancel names the candidate, assessment and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CancelAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        fromStatus: AssessmentStatus.InProgress,
        freezesRepository: true,
      }),
    ).toBe("Cancel Priya Shah's Rate limiter assessment for Backend Engineer");
  });

  test("a completion names the candidate, assessment and role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.CompleteAssessment,
        candidateName: CANDIDATE_NAME,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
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
        assessmentTitle: "Rate limiter",
        version: 1,
        bumpsVersion: false,
        title: null,
        body: null,
        stackTags: null,
        templateRepository: null,
        successCriteria: null,
        codeTaskReference: null,
        settings: {
          from: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          to: {
            ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
            format: AssessmentFormat.Timed,
            timeLimitMinutes: 90,
            enabledEvals: [AssessmentEval.Code],
          },
        },
      }),
    ).toBe(
      "On the Backend Engineer role's Rate limiter assessment: make it timed, allow 90 minutes, run these evals: Code",
    );
  });

  test("a role assessment content edit names each change but not the body", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        version: 2,
        bumpsVersion: true,
        title: { from: "Rate limiter", to: "Token bucket" },
        body: { from: "Old body", to: "New body" },
        stackTags: { from: ["Go"], to: ["TypeScript", "Redis"] },
        templateRepository: { from: "acme/starter", to: null },
        successCriteria: null,
        codeTaskReference: null,
        settings: null,
      }),
    ).toBe(
      "On the Backend Engineer role's Rate limiter assessment: retitle it Token bucket, make the same body changes again, tag its stack TypeScript, Redis, start candidates from a blank repository",
    );
  });

  test("a new role assessment names its role, time budget and whether it goes live", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.AddRoleAssessment,
        roleName: ROLE_NAME,
        title: "Rate limiter",
        body: "Build a rate limiter.",
        stackTags: [],
        templateRepositoryFullName: null,
        successCriteria: [],
        settings: {
          ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          expectedHours: 3,
          deadlineDays: 5,
        },
        codeTaskReference: null,
        activate: true,
      }),
    ).toBe(
      "Write the Rate limiter assessment again for the Backend Engineer role, given out as ~3h, 5 days, and make it live",
    );
  });

  test("a new typed role assessment names its task type and starting repository", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.AddRoleAssessment,
        roleName: ROLE_NAME,
        title: "Refund bug",
        body: "Fix the double refund.",
        stackTags: [],
        templateRepositoryFullName: "acme/payments-starter",
        successCriteria: [],
        settings: {
          ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          codeTaskType: CodeTaskType.BugFix,
          expectedHours: 3,
          deadlineDays: 5,
        },
        codeTaskReference: BUG_FIX_REFERENCE,
        activate: false,
      }),
    ).toBe(
      "Write the Refund bug assessment again for the Backend Engineer role with task type Fix a bug, starting from acme/payments-starter, given out as ~3h, 5 days",
    );
  });

  test("a role assessment edit that rewrites the grader reference says so", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: ROLE_NAME,
        assessmentTitle: "Refund bug",
        version: 1,
        bumpsVersion: false,
        title: null,
        body: null,
        stackTags: null,
        templateRepository: null,
        successCriteria: null,
        codeTaskReference: { from: null, to: BUG_FIX_REFERENCE },
        settings: null,
      }),
    ).toBe(
      "On the Backend Engineer role's Refund bug assessment: rewrite its grader reference the same way",
    );
  });

  test("a removal names the assessment and its role", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.RemoveRoleAssessment,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        sentCount: 2,
      }),
    ).toBe("Take the Rate limiter assessment off the Backend Engineer role");
  });

  test("activating a role assessment reads as a publish", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        from: RoleAssessmentStatus.Draft,
        to: RoleAssessmentStatus.Active,
      }),
    ).toBe("Publish the Backend Engineer role's Rate limiter assessment");
  });

  test("any other status names it in lower case", () => {
    expect(
      buildCopilotActionRetryPrompt({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleName: ROLE_NAME,
        assessmentTitle: "Rate limiter",
        from: RoleAssessmentStatus.Active,
        to: RoleAssessmentStatus.Archived,
      }),
    ).toBe(
      "Move the Backend Engineer role's Rate limiter assessment to archived",
    );
  });
});
