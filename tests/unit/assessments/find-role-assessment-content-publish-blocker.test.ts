import { describe, expect, test } from "vitest";
import { SIMULATION_MIN_READING_MINUTES } from "@/lib/constants/simulations";
import { AssessmentKind, CodeTaskType } from "@/lib/enums/assessments";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import type { CodeTaskReference } from "@/lib/schemas";
import { COMPLETE_VOICE_CALL_EXERCISE } from "../roles/_build-role-assessment-row";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIME_LIMIT_MINUTES = 45;

const BRIEF_BODY = "## Task\nFix the reported crash.";

const TEMPLATE_REPOSITORY = "acme/payments-starter";

const NO_TASK_TYPE = {
  codeTaskType: null,
  codeTaskReference: null,
  templateRepositoryFullName: null,
};

const COMPLETE_BUG_FIX_REFERENCE: CodeTaskReference = {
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

const INCOMPLETE_REFERENCES: readonly CodeTaskReference[] = [
  { type: CodeTaskType.BugFix, bugs: [] },
  {
    type: CodeTaskType.BugFix,
    bugs: [
      { symptom: "Crash", rootCause: "", location: "a.ts", reproCommand: "" },
    ],
  },
  {
    type: CodeTaskType.Refactor,
    preserve: "The public API",
    smell: "",
    testCommand: "",
  },
  {
    type: CodeTaskType.Performance,
    metric: "p95 latency",
    baseline: "800ms",
    target: "",
    benchmarkCommand: "",
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findRoleAssessmentContentPublishBlocker", () => {
  test.each(["", "   \n"])(
    "holds back a coding task whose brief is blank (%j)",
    (body) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Code,
          body,
          exercises: null,
          timeLimitMinutes: null,
          ...NO_TASK_TYPE,
        }),
      ).toBe("Write the brief before making it active");
    },
  );

  test("lets a coding task with a written brief go out", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Code,
        body: "## Task\nBuild a rate limiter.",
        exercises: null,
        timeLimitMinutes: null,
        ...NO_TASK_TYPE,
      }),
    ).toBeNull();
  });

  test.each([
    { exercises: null, timeLimitMinutes: TIME_LIMIT_MINUTES },
    { exercises: [COMPLETE_VOICE_CALL_EXERCISE], timeLimitMinutes: null },
  ])(
    "holds back a simulation missing its scenario or time limit",
    ({ exercises, timeLimitMinutes }) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Simulation,
          body: "",
          exercises,
          timeLimitMinutes,
          ...NO_TASK_TYPE,
        }),
      ).toBe("Pick a scenario and a time limit before making it active");
    },
  );

  test("names the first gap left in a simulation's scenario", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Simulation,
        body: "",
        exercises: [
          {
            ...COMPLETE_VOICE_CALL_EXERCISE,
            persona: { ...COMPLETE_VOICE_CALL_EXERCISE.persona, name: " " },
            maxCallMinutes: TIME_LIMIT_MINUTES,
          },
        ],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
        ...NO_TASK_TYPE,
      }),
    ).toBe("Name the caller");
  });

  test("lets a complete simulation go out", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Simulation,
        body: "",
        exercises: [
          {
            ...COMPLETE_VOICE_CALL_EXERCISE,
            maxCallMinutes: TIME_LIMIT_MINUTES - SIMULATION_MIN_READING_MINUTES,
          },
        ],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
        ...NO_TASK_TYPE,
      }),
    ).toBeNull();
  });

  test.each([
    CodeTaskType.ExtendCodebase,
    CodeTaskType.BugFix,
    CodeTaskType.Refactor,
    CodeTaskType.Performance,
  ])("holds back a %s task with no template repository", (codeTaskType) => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Code,
        body: BRIEF_BODY,
        exercises: null,
        timeLimitMinutes: null,
        codeTaskType,
        codeTaskReference: null,
        templateRepositoryFullName: null,
      }),
    ).toMatch(/^Pick a template repository/);
  });

  test("holds back a bug fix with a repository but no reference", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Code,
        body: BRIEF_BODY,
        exercises: null,
        timeLimitMinutes: null,
        codeTaskType: CodeTaskType.BugFix,
        codeTaskReference: null,
        templateRepositoryFullName: TEMPLATE_REPOSITORY,
      }),
    ).toBe("Fill in the grader reference before making it active");
  });

  test.each(INCOMPLETE_REFERENCES)(
    "holds back a reference missing a fact the grader needs (%#)",
    (codeTaskReference) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Code,
          body: BRIEF_BODY,
          exercises: null,
          timeLimitMinutes: null,
          codeTaskType: codeTaskReference.type,
          codeTaskReference,
          templateRepositoryFullName: TEMPLATE_REPOSITORY,
        }),
      ).toBe("Fill in the grader reference before making it active");
    },
  );

  test("lets a bug fix with its repository and a complete reference go out, commands unwritten", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Code,
        body: BRIEF_BODY,
        exercises: null,
        timeLimitMinutes: null,
        codeTaskType: CodeTaskType.BugFix,
        codeTaskReference: COMPLETE_BUG_FIX_REFERENCE,
        templateRepositoryFullName: TEMPLATE_REPOSITORY,
      }),
    ).toBeNull();
  });

  test.each([null, CodeTaskType.General, CodeTaskType.Greenfield])(
    "needs neither repository nor reference for a %s task",
    (codeTaskType) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Code,
          body: BRIEF_BODY,
          exercises: null,
          timeLimitMinutes: null,
          ...NO_TASK_TYPE,
          codeTaskType,
        }),
      ).toBeNull();
    },
  );
});
