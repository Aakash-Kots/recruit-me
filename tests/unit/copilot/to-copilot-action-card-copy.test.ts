import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentStatus,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { toCopilotActionCardCopy } from "@/lib/helpers/copilot/to-copilot-action-card-copy";
import type {
  CopilotActionPreview,
  RoleAssessmentSettings,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.AddRoleAssessment }
>;

type UpdateRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 4,
  deadlineDays: 5,
  enabledEvals: [AssessmentEval.Code],
};

const ADD_ROLE_ASSESSMENT: AddRoleAssessmentPreview = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleName: "Backend Engineer",
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: [],
  settings: SETTINGS,
  successCriteria: [],
  templateRepositoryFullName: null,
  codeTaskReference: null,
  activate: false,
};

const UPDATE_ROLE_ASSESSMENT: UpdateRoleAssessmentPreview = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleName: "Backend Engineer",
  assessmentTitle: "Rate limiter",
  version: 2,
  bumpsVersion: false,
  title: null,
  body: null,
  stackTags: null,
  templateRepository: null,
  settings: null,
  successCriteria: null,
  codeTaskReference: null,
};

const copy = (preview: CopilotActionPreview) =>
  toCopilotActionCardCopy({ preview, deciderName: "you" });

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotActionCardCopy", () => {
  test("a candidate status change opens with the verb of the status it sets", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.SetRoleCandidateStatus,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      fromStatus: RoleCandidateStatus.Active,
      toStatus: RoleCandidateStatus.Rejected,
    };

    expect(copy(preview)).toEqual({
      headline: "Reject Ada Lovelace",
      context: "Backend Engineer",
    });
    expect(
      copy({ ...preview, toStatus: RoleCandidateStatus.Active }).headline,
    ).toBe("Reopen Ada Lovelace");
  });

  test("a note names who it is posted as", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.AddRoleCandidateNote,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      body: "Strong systems answer.",
    };

    expect(
      toCopilotActionCardCopy({ preview, deciderName: "Grace Hopper" }),
    ).toEqual({
      headline: "Add a note on Ada Lovelace",
      context: "Backend Engineer · posted as Grace Hopper",
    });
  });

  test("a new role flags a category guessed from its name", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.CreateRole,
      name: "Data Engineer",
      description: null,
      category: RoleCategory.Data,
      categoryGuessed: true,
    };

    expect(copy(preview).headline).toBe("Create role Data Engineer");
    expect(copy(preview).context).toBe("Data · guessed from the name");
    expect(copy({ ...preview, categoryGuessed: false }).context).toBe("Data");
  });

  test("a shortlist lists the candidate's other roles, or nothing", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.ShortlistCandidate,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      otherRoleCandidates: [
        { roleName: "Payments", status: RoleCandidateStatus.Rejected },
        { roleName: "Platform", status: RoleCandidateStatus.Active },
      ],
    };

    expect(copy(preview)).toEqual({
      headline: "Shortlist Ada Lovelace for Backend Engineer",
      context: "Also on: Payments (Rejected), Platform (Active)",
    });
    expect(copy({ ...preview, otherRoleCandidates: [] }).context).toBeNull();
  });

  test("issuing names the assessment and its expected hours", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.IssueAssessment,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      expectedHours: 4,
      expiresInDays: 14,
      dueInDays: null,
      deadlineDays: 5,
      timeLimitMinutes: null,
    };

    expect(copy(preview)).toEqual({
      headline: "Send “Rate limiter” to Ada Lovelace",
      context: "Backend Engineer · ~4h",
    });
  });

  test("a role edit has a headline and no context", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.UpdateRole,
      roleName: "Backend Engineer",
      name: null,
      description: null,
      category: null,
      status: { from: RoleStatus.Open, to: RoleStatus.Closed },
    };

    expect(copy(preview)).toEqual({
      headline: "Edit Backend Engineer",
      context: null,
    });
  });

  test("cancel and complete name the candidate's assessment", () => {
    expect(
      copy({
        kind: CopilotActionKind.CancelAssessment,
        candidateName: "Ada Lovelace",
        roleName: "Backend Engineer",
        assessmentTitle: "Rate limiter",
        fromStatus: AssessmentStatus.InProgress,
        freezesRepository: true,
      }),
    ).toEqual({
      headline: "Cancel Ada Lovelace's “Rate limiter”",
      context: "Backend Engineer",
    });
    expect(
      copy({
        kind: CopilotActionKind.CompleteAssessment,
        candidateName: "Ada Lovelace",
        roleName: "Backend Engineer",
        assessmentTitle: "Rate limiter",
      }).headline,
    ).toBe("Complete Ada Lovelace's “Rate limiter”");
  });

  test("a new assessment's context says whether it goes live", () => {
    expect(copy(ADD_ROLE_ASSESSMENT)).toEqual({
      headline: "Add “Rate limiter” to Backend Engineer",
      context: "Added as a draft",
    });
    expect(copy({ ...ADD_ROLE_ASSESSMENT, activate: true }).context).toBe(
      "Goes live as soon as it is added",
    );
  });

  test("an assessment edit's context is its role", () => {
    expect(copy(UPDATE_ROLE_ASSESSMENT)).toEqual({
      headline: "Edit “Rate limiter”",
      context: "Backend Engineer",
    });
    expect(
      copy({ ...UPDATE_ROLE_ASSESSMENT, bumpsVersion: true }).context,
    ).toBe("Backend Engineer");
  });

  test("a role assessment status change opens with its verb", () => {
    expect(
      copy({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleName: "Backend Engineer",
        assessmentTitle: "Rate limiter",
        from: RoleAssessmentStatus.Draft,
        to: RoleAssessmentStatus.Active,
      }),
    ).toEqual({
      headline: "Publish “Rate limiter”",
      context: "Backend Engineer",
    });
  });

  test("removing says whether it deletes or archives", () => {
    const preview: CopilotActionPreview = {
      kind: CopilotActionKind.RemoveRoleAssessment,
      roleName: "Backend Engineer",
      assessmentTitle: "Rate limiter",
      sentCount: 0,
    };

    expect(copy(preview)).toEqual({
      headline: "Remove “Rate limiter” from Backend Engineer",
      context: "Deleted, since none were sent from it",
    });
    expect(copy({ ...preview, sentCount: 3 }).context).toBe(
      "Archived, keeping 3 sent assessments",
    );
  });
});
