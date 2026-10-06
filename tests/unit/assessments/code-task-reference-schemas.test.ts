import { describe, expect, test } from "vitest";
import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { CODE_TASK_MAX_BUGS } from "@/lib/constants/code-task-types";
import { AssessmentKind, CodeTaskType } from "@/lib/enums/assessments";
import { CopilotActionKind } from "@/lib/enums/copilot";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { assertCodeTaskReferenceMatches } from "@/lib/helpers/assessments/assert-code-task-reference-matches";
import {
  type CodeTaskReference,
  codeTaskReferenceSchema,
  copilotActionInputSchema,
  copilotActionPreviewSchema,
  roleAssessmentSettingsSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUG = {
  symptom: "Refunds are applied twice",
  rootCause: "The retry path skips the idempotency key",
  location: "src/refunds.ts",
  reproCommand: "",
};

const BUG_FIX_REFERENCE: CodeTaskReference = {
  type: CodeTaskType.BugFix,
  bugs: [BUG],
};

const REFERENCES: readonly CodeTaskReference[] = [
  BUG_FIX_REFERENCE,
  {
    type: CodeTaskType.Refactor,
    preserve: "The public API of the ledger",
    smell: "One 600-line module",
    testCommand: "bun test",
  },
  {
    type: CodeTaskType.Performance,
    metric: "p95 latency of GET /orders",
    baseline: "800ms",
    target: "under 200ms",
    benchmarkCommand: "",
  },
  {
    type: CodeTaskType.ExtendCodebase,
    conventions: "Services throw typed errors",
    expectedAreas: ["src/orders"],
  },
  {
    type: CodeTaskType.Greenfield,
    designPoints: ["A queue between API and worker"],
  },
];

// Stored before task types: no template repository or reference on the row.
const LEGACY_ADD_INPUT = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleId: "role_1",
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: [],
  settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  successCriteria: [],
  activate: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("codeTaskReferenceSchema", () => {
  test.each(REFERENCES)("parses a $type reference", (reference) => {
    expect(codeTaskReferenceSchema.parse(reference)).toEqual(reference);
  });

  test("has no variant for a general task", () => {
    expect(
      codeTaskReferenceSchema.safeParse({ type: CodeTaskType.General }).success,
    ).toBe(false);
  });

  test("saves a bug fix with no bugs yet, leaving it to the publish blocker", () => {
    expect(
      codeTaskReferenceSchema.safeParse({ type: CodeTaskType.BugFix, bugs: [] })
        .success,
    ).toBe(true);
  });

  test("refuses more bugs than the cap", () => {
    expect(
      codeTaskReferenceSchema.safeParse({
        type: CodeTaskType.BugFix,
        bugs: Array.from({ length: CODE_TASK_MAX_BUGS + 1 }, () => BUG),
      }).success,
    ).toBe(false);
  });
});

describe("roleAssessmentSettingsSchema task type", () => {
  test("accepts a task type on a code assessment", () => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        codeTaskType: CodeTaskType.BugFix,
      }).success,
    ).toBe(true);
  });

  test("refuses a task type on a job simulation", () => {
    expect(
      roleAssessmentSettingsSchema.safeParse({
        ...ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
        codeTaskType: CodeTaskType.BugFix,
      }).success,
    ).toBe(false);
  });
});

describe("assertCodeTaskReferenceMatches", () => {
  test("accepts a reference for the assessment's own task type", () => {
    expect(() =>
      assertCodeTaskReferenceMatches({
        kind: AssessmentKind.Code,
        codeTaskType: CodeTaskType.BugFix,
        codeTaskReference: BUG_FIX_REFERENCE,
      }),
    ).not.toThrow();
  });

  test.each([
    { kind: AssessmentKind.Code, codeTaskType: CodeTaskType.Refactor },
    { kind: AssessmentKind.Code, codeTaskType: CodeTaskType.General },
    { kind: AssessmentKind.Code, codeTaskType: null },
    { kind: AssessmentKind.Simulation, codeTaskType: null },
  ])(
    "refuses a bug-fix reference on a $kind task typed $codeTaskType",
    ({ kind, codeTaskType }) => {
      expect(() =>
        assertCodeTaskReferenceMatches({
          kind,
          codeTaskType,
          codeTaskReference: BUG_FIX_REFERENCE,
        }),
      ).toThrow(AssessmentKindMismatchError);
    },
  );
});

describe("copilot action schemas", () => {
  test("parse an add stored before task types with no repository or reference", () => {
    expect(copilotActionInputSchema.parse(LEGACY_ADD_INPUT)).toMatchObject({
      templateRepositoryFullName: null,
      codeTaskReference: null,
    });
    const { roleId: _roleId, ...preview } = LEGACY_ADD_INPUT;
    expect(
      copilotActionPreviewSchema.parse({
        ...preview,
        roleName: "Backend Engineer",
      }),
    ).toMatchObject({
      templateRepositoryFullName: null,
      codeTaskReference: null,
    });
  });

  test("parse an edit preview stored before task types with no reference change", () => {
    expect(
      copilotActionPreviewSchema.parse({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: "Backend Engineer",
        assessmentTitle: "Rate limiter",
        version: 1,
        bumpsVersion: false,
        title: { from: "Rate limiter", to: "Token bucket" },
        body: null,
        stackTags: null,
        templateRepository: null,
        settings: null,
      }),
    ).toMatchObject({ codeTaskReference: null });
  });
});
