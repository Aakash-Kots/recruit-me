import { describe, expect, test } from "vitest";
import {
  CODE_EVAL_PROMPT_VERSION,
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_NARRATIVE_PROMPT_VERSION,
  STEERING_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalMeterSegmentTone,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { buildEvalCodeCitationHref } from "@/lib/helpers/assessment-evals/build-eval-code-citation-href";
import { buildEvalMeterSegments } from "@/lib/helpers/assessment-evals/build-eval-meter-segments";
import { isEvalPromptStale } from "@/lib/helpers/assessment-evals/is-eval-prompt-stale";
import { listAssessmentEvalTiles } from "@/lib/helpers/assessment-evals/list-assessment-eval-tiles";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import { buildOrgAssessmentEvalRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentEvalRunMeta,
  AssessmentEvalRunView,
  ReleasedEvalRunView,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const RUN_META: AssessmentEvalRunMeta = {
  runId: "run-1",
  attempt: 1,
  modelId: "model",
  providerSlug: null,
  promptVersion: 1,
  codeProfile: null,
  startedAt: null,
  completedAt: null,
  baseSha: null,
  wasTruncated: false,
  unreviewedPaths: [],
  earlierAttempts: [],
  isUpstreamChanged: false,
  narrativePromptVersion: null,
  recordingPromptVersion: null,
  sessionRecordId: null,
  upstreamAttempts: null,
};

const COMPLETED_RUN: ReleasedEvalRunView = {
  ...RUN_META,
  status: AssessmentEvalRunStatus.Completed,
  isInCalibration: false,
  level: 3,
  levelLabel: "Competent",
  summary: "Clear modules.",
  dimensions: [],
  strengths: [],
  concerns: [],
  criteria: null,
  isPromptStale: false,
  coverage: null,
  incidents: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentEvals", () => {
  test("keeps catalog order, dedupes, and drops values outside the catalog", () => {
    expect(
      toAssessmentEvals([
        AssessmentEval.Steering,
        "runnability",
        AssessmentEval.Code,
        AssessmentEval.Code,
      ]),
    ).toEqual([AssessmentEval.Code, AssessmentEval.Steering]);
  });

  test("is empty when nothing is pinned", () => {
    expect(toAssessmentEvals([])).toEqual([]);
  });
});

describe("buildEvalMeterSegments", () => {
  test("fills up to the level and tracks the rest", () => {
    expect(buildEvalMeterSegments(3)).toEqual([
      EvalMeterSegmentTone.Filled,
      EvalMeterSegmentTone.Filled,
      EvalMeterSegmentTone.Filled,
      EvalMeterSegmentTone.Track,
      EvalMeterSegmentTone.Track,
    ]);
  });

  test("covers both ends of the scale", () => {
    expect(
      buildEvalMeterSegments(1).filter(
        (tone) => tone === EvalMeterSegmentTone.Filled,
      ),
    ).toHaveLength(1);
    expect(
      buildEvalMeterSegments(5).every(
        (tone) => tone === EvalMeterSegmentTone.Filled,
      ),
    ).toBe(true);
  });

  test("draws a missing level as absent, never as a low one", () => {
    expect(buildEvalMeterSegments(null)).toEqual(
      Array.from({ length: 5 }, () => EvalMeterSegmentTone.Absent),
    );
  });
});

describe("isEvalPromptStale", () => {
  const PRE_PROFILE = {
    codeTaskType: null,
    profileVersion: null,
    narrativePromptVersion: null,
    recordingPromptVersion: null,
  };

  test("is stale only below the current version", () => {
    expect(
      isEvalPromptStale({
        eval: AssessmentEval.Code,
        promptVersion: CODE_EVAL_PROMPT_VERSION - 1,
        ...PRE_PROFILE,
      }),
    ).toBe(true);
    expect(
      isEvalPromptStale({
        eval: AssessmentEval.Code,
        promptVersion: CODE_EVAL_PROMPT_VERSION,
        ...PRE_PROFILE,
      }),
    ).toBe(false);
  });

  test("is never stale without a version to compare", () => {
    expect(
      isEvalPromptStale({
        eval: AssessmentEval.Code,
        promptVersion: null,
        ...PRE_PROFILE,
      }),
    ).toBe(false);
  });

  test("is stale when the run's profile is below its current version", () => {
    const current = CODE_EVAL_PROFILES[CodeTaskType.BugFix].version;
    expect(
      isEvalPromptStale({
        eval: AssessmentEval.Code,
        promptVersion: CODE_EVAL_PROMPT_VERSION,
        narrativePromptVersion: null,
        recordingPromptVersion: null,
        codeTaskType: CodeTaskType.BugFix,
        profileVersion: current - 1,
      }),
    ).toBe(true);
    expect(
      isEvalPromptStale({
        eval: AssessmentEval.Code,
        promptVersion: CODE_EVAL_PROMPT_VERSION,
        narrativePromptVersion: null,
        recordingPromptVersion: null,
        codeTaskType: CodeTaskType.BugFix,
        profileVersion: current,
      }),
    ).toBe(false);
  });

  const CURRENT_STEERING = {
    ...PRE_PROFILE,
    eval: AssessmentEval.Steering,
    promptVersion: STEERING_PROMPT_VERSION,
    narrativePromptVersion: STEERING_NARRATIVE_PROMPT_VERSION,
    recordingPromptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
  };

  test("is current when every Steering version is current", () => {
    expect(isEvalPromptStale(CURRENT_STEERING)).toBe(false);
  });

  test("is stale when the Steering narrative prompt is below its current version", () => {
    expect(
      isEvalPromptStale({
        ...CURRENT_STEERING,
        narrativePromptVersion: STEERING_NARRATIVE_PROMPT_VERSION - 1,
      }),
    ).toBe(true);
  });

  test("is stale when the incident recording check is below its current version", () => {
    expect(
      isEvalPromptStale({
        ...CURRENT_STEERING,
        recordingPromptVersion: INCIDENT_RECORDING_PROMPT_VERSION - 1,
      }),
    ).toBe(true);
  });

  test("is never stale on a missing narrative or recording version", () => {
    expect(
      isEvalPromptStale({
        ...CURRENT_STEERING,
        narrativePromptVersion: null,
        recordingPromptVersion: null,
      }),
    ).toBe(false);
  });
});

describe("toEvalRunPill", () => {
  test("labels a missing run as not run", () => {
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Code,
        run: null,
        awaitingUpstream: null,
      }),
    ).toEqual({
      tone: StatusTone.Gray,
      label: "Not run",
    });
  });

  test("words a running steering run as waiting for late activity", () => {
    const run: AssessmentEvalRunView = {
      ...RUN_META,
      status: AssessmentEvalRunStatus.Running,
    };
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Steering,
        run,
        awaitingUpstream: null,
      })?.label,
    ).toBe("Waiting for late activity");
    expect(
      toEvalRunPill({ eval: AssessmentEval.Code, run, awaitingUpstream: null })
        ?.label,
    ).toBe("Running");
  });

  test("names the upstream a pending run is waiting for", () => {
    const run: AssessmentEvalRunView = {
      ...RUN_META,
      status: AssessmentEvalRunStatus.Pending,
    };
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Steering,
        run,
        awaitingUpstream: AssessmentEval.Code,
      }),
    ).toEqual({ tone: StatusTone.Gray, label: "Waiting for Code" });
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Steering,
        run,
        awaitingUpstream: null,
      })?.label,
    ).toBe("Queued");
  });

  test("shows no pill for a current result and an amber one for a stale result", () => {
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Code,
        run: COMPLETED_RUN,
        awaitingUpstream: null,
      }),
    ).toBeNull();
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Code,
        run: { ...COMPLETED_RUN, isPromptStale: true },
        awaitingUpstream: null,
      }),
    ).toEqual({ tone: StatusTone.Amber, label: "Older prompt" });
  });

  test("marks failures red and incomplete citations amber", () => {
    const failed: AssessmentEvalRunView = {
      ...RUN_META,
      status: AssessmentEvalRunStatus.Failed,
      error: "boom",
    };
    const citationFailed: AssessmentEvalRunView = {
      ...RUN_META,
      status: AssessmentEvalRunStatus.CitationFailed,
      error: "uncited",
    };
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Code,
        run: failed,
        awaitingUpstream: null,
      })?.tone,
    ).toBe(StatusTone.Red);
    expect(
      toEvalRunPill({
        eval: AssessmentEval.Code,
        run: citationFailed,
        awaitingUpstream: null,
      })?.tone,
    ).toBe(StatusTone.Amber);
  });
});

describe("buildEvalCodeCitationHref", () => {
  test("links the file at the submitted head, encoding each path segment", () => {
    expect(
      buildEvalCodeCitationHref({
        repositoryHtmlUrl: "https://github.com/acme/repo",
        headSha: "abc123",
        path: "src/my file#1.ts",
        lines: null,
      }),
    ).toBe("https://github.com/acme/repo/blob/abc123/src/my%20file%231.ts");
  });

  test("anchors a line range, and a single line without a range", () => {
    const input = {
      repositoryHtmlUrl: "https://github.com/acme/repo",
      headSha: "abc",
      path: "a.ts",
    };
    expect(
      buildEvalCodeCitationHref({ ...input, lines: { start: 3, end: 9 } }),
    ).toBe("https://github.com/acme/repo/blob/abc/a.ts#L3-L9");
    expect(
      buildEvalCodeCitationHref({ ...input, lines: { start: 4, end: 4 } }),
    ).toBe("https://github.com/acme/repo/blob/abc/a.ts#L4");
  });

  test("is null without a repository", () => {
    expect(
      buildEvalCodeCitationHref({
        repositoryHtmlUrl: null,
        headSha: "abc",
        path: "a.ts",
        lines: null,
      }),
    ).toBeNull();
  });
});

describe("listAssessmentEvalTiles", () => {
  test("gives every visible eval a view and ignores runs of hidden evals", () => {
    const tiles = listAssessmentEvalTiles({
      visible: [AssessmentEval.Steering],
      runsByEval: new Map([[AssessmentEval.Code, COMPLETED_RUN]]),
      calibrationLevelsByEval: new Map(),
      headRuns: [],
    });
    expect(
      tiles.map((tile) => [tile.eval, tile.label, tile.run?.status ?? null]),
    ).toEqual([[AssessmentEval.Steering, "Steering", null]]);
  });
});

describe("buildOrgAssessmentEvalRoute", () => {
  test("links to the detail page open on the eval's tab", () => {
    expect(
      buildOrgAssessmentEvalRoute({
        slug: "acme",
        assessmentId: "a1",
        eval: AssessmentEval.Steering,
      }),
    ).toBe(`/org/acme/assessments/a1?eval=steering`);
  });
});
