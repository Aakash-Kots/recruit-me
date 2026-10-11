import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_EVAL_RUN_STATUS_NOTES,
  CODE_EVAL_PROMPT_VERSION,
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_NARRATIVE_PROMPT_VERSION,
  STEERING_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalMilestone,
  AssessmentEvalRunStatus,
  CodeDimension,
  EvalCitationKind,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { toAssessmentEvalRunView } from "@/lib/helpers/assessment-evals/to-assessment-eval-run-view";
import type {
  AssessmentEvidenceResolution,
  StoredEvalDimensionRate,
  StoredEvalRunRecord,
  ToAssessmentEvalRunViewInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const HTML_URL = "https://github.com/acme/repo";
const HEAD_SHA = "f".repeat(40);
const COMMIT_SHA = "c".repeat(40);

const STORED_RUN: StoredEvalRunRecord = {
  id: "run-1",
  eval: AssessmentEval.Code,
  status: AssessmentEvalRunStatus.Completed,
  attempt: 2,
  promptVersion: CODE_EVAL_PROMPT_VERSION,
  narrativePromptVersion: null,
  recordingPromptVersion: null,
  codeTaskType: null,
  profileVersion: null,
  modelId: "model",
  providerSlug: "provider",
  upstreamAttempts: null,
  sessionRecordId: null,
  coverage: null,
  level: 4,
  summary: "Clear modules.",
  dimensions: [
    {
      key: CodeDimension.Testing,
      level: 2,
      rationale: "Few tests.",
      citations: [
        {
          path: "src/a.ts",
          hunkHeader: "@@ -1 +1 @@",
          quote: "export const a = 1;",
        },
      ],
    },
    {
      key: CodeDimension.StructureAndDesign,
      level: 4,
      rationale: "Well split.",
      citations: [],
    },
    { key: "retired_dimension", level: 3, rationale: "Old.", citations: [] },
  ],
  strengths: [
    { text: "Small commits.", citations: [`C:${COMMIT_SHA}`, "P:3", "E:gone"] },
  ],
  concerns: [],
  criteria: null,
  baseSha: "b".repeat(40),
  wasTruncated: true,
  unreviewedPaths: ["vendor/big.js"],
  error: null,
  startedAt: new Date("2026-09-26T10:00:00Z"),
  completedAt: new Date("2026-09-26T10:05:00Z"),
};

const RESOLUTIONS = new Map<string, AssessmentEvidenceResolution>([
  [
    `C:${COMMIT_SHA}`,
    {
      kind: EvalCitationKind.Commit,
      key: `C:${COMMIT_SHA}`,
      sha: COMMIT_SHA,
      subject: "Add a",
    },
  ],
  [
    "P:3",
    {
      kind: EvalCitationKind.PullRequest,
      key: "P:3",
      number: 3,
      title: "Feature",
    },
  ],
]);

const INPUT: ToAssessmentEvalRunViewInput = {
  run: STORED_RUN,
  headSha: HEAD_SHA,
  repositoryHtmlUrl: HTML_URL,
  resolutions: RESOLUTIONS,
  earlierAttempts: [],
  headRuns: [],
  incidents: [],
};

const STEERING_RATE: StoredEvalDimensionRate = {
  good: 3,
  partial: 1,
  missed: 1,
  unknown: 0,
  excluded: 2,
  weightedScore: 0.7,
  counted: 5,
};

const STEERING_RUN: StoredEvalRunRecord = {
  ...STORED_RUN,
  eval: AssessmentEval.Steering,
  promptVersion: STEERING_PROMPT_VERSION,
  narrativePromptVersion: STEERING_NARRATIVE_PROMPT_VERSION,
  recordingPromptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
  level: 4,
  dimensions: [
    {
      key: SteeringDimension.Oversight,
      level: 4,
      rationale: "Checked each diff.",
      citations: [],
      rate: STEERING_RATE,
    },
    {
      key: SteeringDimension.Recovery,
      level: null,
      rationale: "Too few incidents.",
      citations: [],
    },
  ],
  baseSha: null,
  wasTruncated: false,
  unreviewedPaths: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentEvalRunView", () => {
  test("builds a completed view with its level label and freshness", () => {
    const view = toAssessmentEvalRunView(INPUT);
    expect(view.status).toBe(AssessmentEvalRunStatus.Completed);
    if (view.status !== AssessmentEvalRunStatus.Completed) return;
    expect(view.levelLabel).toBe("Strong");
    expect(view.isPromptStale).toBe(false);
    expect(view.attempt).toBe(2);
  });

  test("orders dimensions by the eval's definition and keeps unknown keys last, unlabelled", () => {
    const view = toAssessmentEvalRunView(INPUT);
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.dimensions.map((dimension) => dimension.key)).toEqual([
      CodeDimension.StructureAndDesign,
      CodeDimension.Testing,
      "retired_dimension",
    ]);
    expect(view.dimensions[0]?.label).toBe("Structure and design");
    expect(view.dimensions[0]?.descriptor).not.toBeNull();
    expect(view.dimensions[2]).toMatchObject({
      label: "retired_dimension",
      descriptor: null,
    });
  });

  test("links code, commit and pull request citations, and keeps unresolved keys", () => {
    const view = toAssessmentEvalRunView(INPUT);
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.dimensions[1]?.citations[0]).toMatchObject({
      kind: EvalCitationKind.Code,
      href: `${HTML_URL}/blob/${HEAD_SHA}/src/a.ts`,
    });
    expect(view.strengths[0]?.citations).toEqual([
      {
        kind: EvalCitationKind.Commit,
        key: `C:${COMMIT_SHA}`,
        sha: COMMIT_SHA,
        subject: "Add a",
        href: `${HTML_URL}/commit/${COMMIT_SHA}`,
      },
      {
        kind: EvalCitationKind.PullRequest,
        key: "P:3",
        number: 3,
        title: "Feature",
        href: `${HTML_URL}/pull/3`,
      },
      { kind: EvalCitationKind.Unresolved, key: "E:gone" },
    ]);
    expect(view.unreviewedPaths).toEqual([
      {
        path: "vendor/big.js",
        href: `${HTML_URL}/blob/${HEAD_SHA}/vendor/big.js`,
      },
    ]);
  });

  test("maps a line citation to a line-range view anchored to its lines", () => {
    const lineCitation = {
      path: "src/a.ts",
      startLine: 3,
      endLine: 9,
      quote: "export const a = 1;",
    };
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        concerns: [{ text: "Magic number.", citations: [lineCitation] }],
      },
    });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.concerns[0]?.citations[0]).toEqual({
      kind: EvalCitationKind.CodeLines,
      ...lineCitation,
      href: `${HTML_URL}/blob/${HEAD_SHA}/src/a.ts#L3-L9`,
    });
  });

  test("maps each criterion's citations like any other, and keeps no criteria as null", () => {
    const lineCitation = {
      path: "src/a.ts",
      startLine: 3,
      endLine: 9,
      quote: "export const a = 1;",
    };
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        criteria: [
          {
            id: "C1",
            verdict: CriterionVerdict.Met,
            rationale: "Keys dedupe.",
            citations: [lineCitation],
          },
          {
            id: "C2",
            verdict: CriterionVerdict.Missed,
            rationale: "No cap.",
            citations: [],
          },
        ],
      },
    });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.criteria).toEqual([
      {
        id: "C1",
        verdict: CriterionVerdict.Met,
        rationale: "Keys dedupe.",
        citations: [
          {
            kind: EvalCitationKind.CodeLines,
            ...lineCitation,
            href: `${HTML_URL}/blob/${HEAD_SHA}/src/a.ts#L3-L9`,
          },
        ],
      },
      {
        id: "C2",
        verdict: CriterionVerdict.Missed,
        rationale: "No cap.",
        citations: [],
      },
    ]);

    const without = toAssessmentEvalRunView(INPUT);
    if (without.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(without.criteria).toBeNull();
  });

  test("leaves every link null without a repository", () => {
    const view = toAssessmentEvalRunView({ ...INPUT, repositoryHtmlUrl: null });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.strengths[0]?.citations[0]).toMatchObject({ href: null });
    expect(view.unreviewedPaths[0]?.href).toBeNull();
  });

  test("orders a profiled run's dimensions by its profile, labelled from the catalog", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        codeTaskType: CodeTaskType.BugFix,
        profileVersion: 1,
        dimensions: [
          {
            key: CodeDimension.Readability,
            level: 3,
            rationale: "",
            citations: [],
          },
          {
            key: CodeDimension.Diagnosis,
            level: 4,
            rationale: "",
            citations: [],
          },
          {
            key: CodeDimension.Testing,
            level: 2,
            rationale: "",
            citations: [],
          },
        ],
      },
    });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.dimensions.map((dimension) => dimension.key)).toEqual([
      CodeDimension.Diagnosis,
      CodeDimension.Readability,
      CodeDimension.Testing,
    ]);
    expect(view.dimensions[0]?.label).toBe("Diagnosis");
    expect(view.dimensions[2]?.label).toBe("Testing");
    expect(view.codeProfile).toEqual({
      codeTaskType: CodeTaskType.BugFix,
      profileVersion: 1,
    });
  });

  test("carries no profile for a run graded before profiles", () => {
    expect(toAssessmentEvalRunView(INPUT).codeProfile).toBeNull();
  });

  test("flags a result graded under an older profile", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        codeTaskType: CodeTaskType.BugFix,
        profileVersion: 0,
      },
    });
    expect(
      view.status === AssessmentEvalRunStatus.Completed && view.isPromptStale,
    ).toBe(true);
  });

  test("flags a result judged under an older contract", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: { ...STORED_RUN, promptVersion: CODE_EVAL_PROMPT_VERSION - 1 },
    });
    expect(
      view.status === AssessmentEvalRunStatus.Completed && view.isPromptStale,
    ).toBe(true);
  });

  test("reads a completed row of a released eval with no level as failed", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: { ...STORED_RUN, level: null },
    });
    expect(view.status).toBe(AssessmentEvalRunStatus.Failed);
  });

  test("carries the stored summary as a settled run's reason, with a fallback", () => {
    const settled = {
      ...STORED_RUN,
      status: AssessmentEvalRunStatus.NotAssessable,
      level: null,
    };
    expect(
      toAssessmentEvalRunView({
        ...INPUT,
        run: { ...settled, summary: "No baseline." },
      }),
    ).toMatchObject({
      reason: "No baseline.",
    });
    expect(
      toAssessmentEvalRunView({ ...INPUT, run: { ...settled, summary: null } }),
    ).toMatchObject({
      reason:
        ASSESSMENT_EVAL_RUN_STATUS_NOTES[AssessmentEvalRunStatus.NotAssessable],
    });
  });

  test("carries a citation failure's error", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        status: AssessmentEvalRunStatus.CitationFailed,
        level: null,
        error: "uncited: testing",
      },
    });
    expect(view).toMatchObject({
      status: AssessmentEvalRunStatus.CitationFailed,
      error: "uncited: testing",
    });
  });

  test("shows only the dimensions a steering run stored", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: {
        ...STORED_RUN,
        eval: AssessmentEval.Steering,
        dimensions: [
          {
            key: SteeringDimension.Oversight,
            level: 3,
            rationale: "",
            citations: ["T:started"],
          },
        ],
      },
      resolutions: new Map([
        [
          "T:started",
          {
            kind: EvalCitationKind.Milestone,
            key: "T:started",
            milestone: AssessmentEvalMilestone.Started,
            at: new Date("2026-09-26T09:00:00Z"),
          },
        ],
      ]),
    });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view.dimensions).toHaveLength(1);
    expect(view.dimensions[0]?.citations[0]?.kind).toBe(
      EvalCitationKind.Milestone,
    );
  });

  test("hides every level of a completed Steering run, which is in calibration", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: STEERING_RUN,
      earlierAttempts: [
        {
          attempt: 1,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          promptVersion: STEERING_PROMPT_VERSION,
          modelId: "model",
          completedAt: new Date("2026-09-26T09:00:00Z"),
        },
      ],
    });
    if (view.status !== AssessmentEvalRunStatus.Completed)
      throw new Error("expected completed");
    expect(view).toMatchObject({
      isInCalibration: true,
      level: null,
      levelLabel: null,
      summary: "Clear modules.",
      isPromptStale: false,
    });
    expect(
      view.dimensions.map(({ key, level, descriptor, rate }) => ({
        key,
        level,
        descriptor,
        rate,
      })),
    ).toEqual([
      {
        key: SteeringDimension.Oversight,
        level: null,
        descriptor: null,
        rate: STEERING_RATE,
      },
      {
        key: SteeringDimension.Recovery,
        level: null,
        descriptor: null,
        rate: null,
      },
    ]);
    expect(
      view.earlierAttempts.map(({ attempt, level }) => ({ attempt, level })),
    ).toEqual([{ attempt: 1, level: null }]);
  });

  test("reads a completed Steering run with no level as in calibration, not failed", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      run: { ...STEERING_RUN, level: null },
    });
    expect(view).toMatchObject({
      status: AssessmentEvalRunStatus.Completed,
      isInCalibration: true,
      level: null,
    });
  });

  test("keeps a released Code run's earlier attempt levels", () => {
    const view = toAssessmentEvalRunView({
      ...INPUT,
      earlierAttempts: [
        {
          attempt: 1,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          promptVersion: CODE_EVAL_PROMPT_VERSION,
          modelId: "model",
          completedAt: new Date("2026-09-26T09:00:00Z"),
        },
      ],
    });
    expect(view.earlierAttempts[0]?.level).toBe(3);
    expect(view).toMatchObject({ isInCalibration: false, level: 4 });
  });
});
