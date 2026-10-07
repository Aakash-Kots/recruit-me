import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentFormat,
  AssessmentKind,
  CodeTaskType,
} from "@/lib/enums/assessments";
import {
  CopilotActionCardBlockKind,
  CopilotActionCardLayout,
  CopilotActionCardRowKind,
  CopilotActionCardSection,
  CopilotActionCardValueKind,
  CopilotActionKind,
  CopilotActionListItemChange,
  CopilotActionStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toCopilotActionCardBody } from "@/lib/helpers/copilot/to-copilot-action-card-body";
import type {
  CopilotActionOutcome,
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

type IssueAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.IssueAssessment }
>;

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  kind: AssessmentKind.Code,
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  enabledEvals: [AssessmentEval.Code],
};

const ADD_ROLE_ASSESSMENT: AddRoleAssessmentPreview = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleName: "Backend Engineer",
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go", "Redis"],
  settings: { ...SETTINGS, codeTaskType: CodeTaskType.Greenfield },
  successCriteria: [
    { text: "Handles bursts", priority: SuccessCriterionPriority.Must },
  ],
  templateRepositoryFullName: "acme/api-gateway-starter",
  codeTaskReference: {
    type: CodeTaskType.Greenfield,
    designPoints: ["Token bucket per key"],
  },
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

const ISSUE_ASSESSMENT: IssueAssessmentPreview = {
  kind: CopilotActionKind.IssueAssessment,
  candidateName: "Ada Lovelace",
  roleName: "Backend Engineer",
  assessmentTitle: "Rate limiter",
  expectedHours: 4,
  expiresInDays: 14,
  dueInDays: 3,
  deadlineDays: 5,
  timeLimitMinutes: null,
};

const body = (
  preview: CopilotActionPreview,
  outcome: CopilotActionOutcome | null = null,
) =>
  toCopilotActionCardBody({
    action: {
      id: "action",
      callId: "call",
      status: CopilotActionStatus.Pending,
      preview,
      outcome,
      errorMessage: null,
      proposedAt: new Date("2026-10-06T10:00:00.000Z"),
      expiresAt: new Date("2026-10-07T10:00:00.000Z"),
      decidedAt: null,
    },
    viewerAccess: CopilotThreadAccess.Author,
    timeZone: "UTC",
  });

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotActionCardBody", () => {
  test("a new assessment lists every field, so it groups by section with its brief", () => {
    const result = body(ADD_ROLE_ASSESSMENT);

    expect(result.layout).toBe(CopilotActionCardLayout.Grouped);
    expect(result.rows.map((row) => row.label)).toEqual([
      "Task",
      "Starts from",
      "Stack",
      "Format",
      "Deadline",
      "Environment",
      "Evals",
      "AI keys",
      "Follow-up",
      "Criteria",
      "Reference",
    ]);
    expect(result.block).toEqual({
      kind: CopilotActionCardBlockKind.Brief,
      body: "Build a rate limiter.",
    });
    expect(result.notes).toEqual([]);
  });

  test("a timed code assessment notes that it records the screen", () => {
    const result = body({
      ...ADD_ROLE_ASSESSMENT,
      settings: {
        ...SETTINGS,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
      },
    });

    expect(result.notes).toEqual([
      "Timed code assessments record the candidate's screen and audio.",
    ]);
  });

  test("an edit pairs settings row by row and names the ones it leaves alone", () => {
    const result = body({
      ...UPDATE_ROLE_ASSESSMENT,
      settings: {
        from: SETTINGS,
        to: {
          ...SETTINGS,
          format: AssessmentFormat.Timed,
          timeLimitMinutes: 90,
        },
      },
    });

    expect(result.layout).toBe(CopilotActionCardLayout.Table);
    expect(result.rows).toEqual([
      {
        kind: CopilotActionCardRowKind.Change,
        label: "Format",
        section: CopilotActionCardSection.Setup,
        from: {
          kind: CopilotActionCardValueKind.Text,
          text: "Take-home · ~4h",
          note: null,
        },
        to: {
          kind: CopilotActionCardValueKind.Text,
          text: "Timed · 90 min",
          note: null,
        },
      },
      {
        kind: CopilotActionCardRowKind.Change,
        label: "Start window",
        section: CopilotActionCardSection.Setup,
        from: {
          kind: CopilotActionCardValueKind.Text,
          text: "Deadline: 5 days",
          note: null,
        },
        to: {
          kind: CopilotActionCardValueKind.Text,
          text: "Before the invite expires",
          note: null,
        },
      },
    ]);
    expect(result.unchangedSettings).toEqual([
      "Environment",
      "Evals",
      "AI keys",
      "Follow-up",
    ]);
    expect(result.notes).toEqual([
      "Assessments already sent keep the settings they went out with.",
      "Timed code assessments record the candidate's screen and audio.",
    ]);
  });

  test("an edit marks criteria it keeps, adds and drops", () => {
    const result = body({
      ...UPDATE_ROLE_ASSESSMENT,
      successCriteria: {
        from: [
          { text: "Handles bursts", priority: SuccessCriterionPriority.Must },
          { text: "Has a README", priority: SuccessCriterionPriority.Nice },
        ],
        to: [
          { text: "Handles bursts", priority: SuccessCriterionPriority.Must },
          { text: "Has tests", priority: SuccessCriterionPriority.Should },
        ],
      },
    });
    const [criteria] = result.rows;

    expect(
      criteria?.kind === CopilotActionCardRowKind.Value && criteria.value,
    ).toEqual({
      kind: CopilotActionCardValueKind.List,
      items: [
        {
          text: "Handles bursts",
          note: "Must",
          change: CopilotActionListItemChange.Kept,
        },
        {
          text: "Has tests",
          note: "Should",
          change: CopilotActionListItemChange.Added,
        },
        {
          text: "Has a README",
          note: "Nice to have",
          change: CopilotActionListItemChange.Removed,
        },
      ],
    });
  });

  test("a version bump is a row and a note, and the brief edit is a diff", () => {
    const result = body({
      ...UPDATE_ROLE_ASSESSMENT,
      bumpsVersion: true,
      body: { from: "Old brief.", to: "New brief." },
    });

    expect(result.rows.map((row) => row.label)).toEqual(["Version"]);
    expect(result.block).toEqual({
      kind: CopilotActionCardBlockKind.BriefDiff,
      from: "Old brief.",
      to: "New brief.",
    });
    expect(result.notes).toEqual([
      "Sent assessments keep v2 and the settings they went out with.",
    ]);
  });

  test("issuing reads deadlines as relative until the confirm sets them", () => {
    const pending = body(ISSUE_ASSESSMENT);

    expect(pending.rows).toEqual([
      {
        kind: CopilotActionCardRowKind.Value,
        label: "Due",
        section: CopilotActionCardSection.Basics,
        value: {
          kind: CopilotActionCardValueKind.Text,
          text: "3 days after you confirm",
          note: null,
        },
      },
      {
        kind: CopilotActionCardRowKind.Value,
        label: "Invitation",
        section: CopilotActionCardSection.Basics,
        value: {
          kind: CopilotActionCardValueKind.Text,
          text: "Expires 14 days after you confirm",
          note: null,
        },
      },
    ]);
    expect(pending.notes).toEqual([
      "No email is sent; share the link from the candidate page.",
    ]);
    expect(
      body({ ...ISSUE_ASSESSMENT, dueInDays: null }).rows[0],
    ).toMatchObject({
      value: { text: "5 days after they accept", note: "assessment default" },
    });
  });

  test("a note is its body alone, with no table", () => {
    const result = body({
      kind: CopilotActionKind.AddRoleCandidateNote,
      candidateName: "Ada Lovelace",
      roleName: "Backend Engineer",
      body: "Strong systems answer.",
    });

    expect(result).toEqual({
      layout: CopilotActionCardLayout.Table,
      rows: [],
      unchangedSettings: [],
      block: {
        kind: CopilotActionCardBlockKind.Note,
        body: "Strong systems answer.",
      },
      notes: [],
    });
  });
});
