import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { buildEvalReport } from "@/lib/helpers/assessment-evals/build-eval-report";
import { describeCitationChip } from "@/lib/helpers/assessment-evals/describe-citation-chip";
import { describeEvalScope } from "@/lib/helpers/assessment-evals/describe-eval-scope";
import {
  rankEvalConcerns,
  rankEvalStrengths,
} from "@/lib/helpers/assessment-evals/rank-eval-findings";
import { splitLeadSentence } from "@/lib/helpers/assessment-evals/split-lead-sentence";
import type {
  AssessmentEvalCitationView,
  AssessmentEvalClaimView,
  AssessmentEvalDimensionView,
  CompletedEvalRunView,
} from "@/lib/types/assessment-evals";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const UTC = "UTC";

const RETRY_LINES: AssessmentEvalCitationView = {
  kind: EvalCitationKind.CodeLines,
  path: "src/jobs/retry.ts",
  startLine: 12,
  endLine: 30,
  quote: "for (;;) {}",
  href: null,
};

const RETRY_OTHER_LINES: AssessmentEvalCitationView = {
  ...RETRY_LINES,
  startLine: 40,
  endLine: 40,
};

const README_LINES: AssessmentEvalCitationView = {
  kind: EvalCitationKind.CodeLines,
  path: "README.md",
  startLine: 1,
  endLine: 4,
  quote: "# Payments",
  href: null,
};

const FIRST_COMMIT: AssessmentEvalCitationView = {
  kind: EvalCitationKind.Commit,
  key: "C:1",
  sha: "a1b2c3d4e5f6a7b8",
  subject: "add retry",
  href: null,
};

const DIMENSIONS: AssessmentEvalDimensionView[] = [
  {
    key: "design",
    label: "Design",
    level: 4,
    descriptor: "Clear seams.",
    rationale: "Modules are well split. Each has one job.",
    citations: [README_LINES],
  },
  {
    key: "errors",
    label: "Error handling",
    level: 2,
    descriptor: "Errors are swallowed.",
    rationale: "The retry loop never gives up.",
    citations: [RETRY_OTHER_LINES],
  },
];

const CONCERNS: AssessmentEvalClaimView[] = [
  { text: "Commit messages are terse.", citations: [FIRST_COMMIT] },
  { text: "The retry loop has no ceiling.", citations: [RETRY_LINES] },
];

const STRENGTHS: AssessmentEvalClaimView[] = [
  { text: "Retries are at least attempted.", citations: [RETRY_LINES] },
  { text: "The README explains the layout.", citations: [README_LINES] },
];

const COMPLETED_RUN = {
  runId: "run-1",
  attempt: 1,
  modelId: "model",
  providerSlug: null,
  promptVersion: 3,
  startedAt: null,
  completedAt: null,
  baseSha: null,
  wasTruncated: false,
  unreviewedPaths: [],
  judgedSessionCount: null,
  status: AssessmentEvalRunStatus.Completed,
  level: 3,
  levelLabel: "Competent",
  summary: "Solid structure, e.g. clear modules. Error handling lags.",
  dimensions: DIMENSIONS,
  strengths: STRENGTHS,
  concerns: CONCERNS,
  criteria: null,
  isPromptStale: false,
} satisfies CompletedEvalRunView;

const DETAIL = {
  submissionHeadSha: "ffff0000ffff0000",
  format: null,
  collectionReason: null,
  afterDeadlineCommitCount: 0,
} as unknown as AssessmentBusinessDetail;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitLeadSentence", () => {
  test("splits off the first sentence and keeps the rest", () => {
    expect(
      splitLeadSentence("It works. Tests are thin. Docs are fine."),
    ).toEqual({
      lead: "It works.",
      rest: "Tests are thin. Docs are fine.",
    });
  });

  test("does not cut at an abbreviation or a version number", () => {
    expect(
      splitLeadSentence(
        "They shipped v2.1 of the retry, e.g. with backoff. It holds up.",
      ),
    ).toEqual({
      lead: "They shipped v2.1 of the retry, e.g. with backoff.",
      rest: "It holds up.",
    });
  });

  test("has no rest for a single sentence", () => {
    expect(splitLeadSentence("  Only one.  ")).toEqual({
      lead: "Only one.",
      rest: null,
    });
  });
});

describe("rankEvalConcerns", () => {
  test("puts concerns tied to the weakest dimension first", () => {
    expect(
      rankEvalConcerns({ claims: CONCERNS, dimensions: DIMENSIONS }).map(
        ({ position }) => position,
      ),
    ).toEqual([1, 0]);
  });

  test("keeps the judge's order when no evidence ties a concern to a dimension", () => {
    expect(
      rankEvalConcerns({ claims: CONCERNS, dimensions: [] }).map(
        ({ position }) => position,
      ),
    ).toEqual([0, 1]);
  });
});

describe("rankEvalStrengths", () => {
  test("puts strengths tied to the strongest dimension first", () => {
    expect(
      rankEvalStrengths({ claims: STRENGTHS, dimensions: DIMENSIONS }).map(
        ({ position }) => position,
      ),
    ).toEqual([1, 0]);
  });
});

describe("describeCitationChip", () => {
  test("labels a line range by file name and keeps the path for the full label", () => {
    expect(
      describeCitationChip({
        citation: RETRY_LINES,
        displayTimeZone: UTC,
        clockStartedAt: null,
      }),
    ).toEqual({
      label: "retry.ts:12–30",
      fullLabel: "src/jobs/retry.ts:12–30",
    });
  });

  test("labels a single line without a range", () => {
    expect(
      describeCitationChip({
        citation: RETRY_OTHER_LINES,
        displayTimeZone: UTC,
        clockStartedAt: null,
      }).label,
    ).toBe("retry.ts:40");
  });

  test("labels a commit by its short sha and subject", () => {
    expect(
      describeCitationChip({
        citation: FIRST_COMMIT,
        displayTimeZone: UTC,
        clockStartedAt: null,
      }).label,
    ).toBe("a1b2c3d add retry");
  });

  test("labels a recording moment by its offset into the clock", () => {
    expect(
      describeCitationChip({
        citation: {
          kind: EvalCitationKind.RecordingMoment,
          key: "O:1",
          at: new Date("2026-09-30T10:12:04Z"),
          label: "approved edit",
        },
        displayTimeZone: UTC,
        clockStartedAt: new Date("2026-09-30T10:00:00Z"),
      }).label,
    ).toBe("12:04 approved edit");
  });

  test("marks an unresolved key as not found", () => {
    expect(
      describeCitationChip({
        citation: { kind: EvalCitationKind.Unresolved, key: "E:9" },
        displayTimeZone: UTC,
        clockStartedAt: null,
      }).label,
    ).toBe("E:9 · not found");
  });
});

describe("buildEvalReport", () => {
  const report = buildEvalReport(COMPLETED_RUN);

  test("leads the verdict with the summary's first sentence", () => {
    expect(report.verdict).toEqual({
      lead: "Solid structure, e.g. clear modules.",
      rest: "Error handling lags.",
    });
  });

  test("splits each dimension's rationale into a takeaway and the rest", () => {
    expect(report.dimensions.map(({ rationale }) => rationale)).toEqual([
      { lead: "Modules are well split.", rest: "Each has one job." },
      { lead: "The retry loop never gives up.", rest: null },
    ]);
  });

  test("keys evidence by the judge's position, whatever the ranked order", () => {
    expect(report.concerns.map(({ position }) => position)).toEqual([1, 0]);
    expect(
      report.concerns.map(({ evidence }) => evidence.map(({ id }) => id)),
    ).toEqual([["c.1.0"], ["c.0.0"]]);
  });

  test("lists every citation in reading order: concerns, dimensions, then strengths", () => {
    expect(report.evidence.map(({ id }) => id)).toEqual([
      "c.1.0",
      "c.0.0",
      "d.design.0",
      "d.errors.0",
      "s.1.0",
      "s.0.0",
    ]);
  });

  test("gives each citation the claim or dimension it backs as context", () => {
    expect(report.evidence.find(({ id }) => id === "d.errors.0")?.context).toBe(
      "Error handling",
    );
  });
});

describe("describeEvalScope", () => {
  test("flags a truncated code review as narrow", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Code,
        run: { ...COMPLETED_RUN, wasTruncated: true },
        detail: DETAIL,
      }).isNarrow,
    ).toBe(true);
  });

  test("flags a code review with unread files as narrow", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Code,
        run: {
          ...COMPLETED_RUN,
          unreviewedPaths: [{ path: "src/a.ts", href: null }],
        },
        detail: DETAIL,
      }).isNarrow,
    ).toBe(true);
  });

  test("reads a complete code review as full, with its reviewed range", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Code,
        run: { ...COMPLETED_RUN, baseSha: "0000ffff0000ffff" },
        detail: DETAIL,
      }),
    ).toEqual({ isNarrow: false, lines: ["Reviewed 0000fff…ffff000."] });
  });
});
