import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { buildEvalReport } from "@/lib/helpers/assessment-evals/build-eval-report";
import { describeCitationChip } from "@/lib/helpers/assessment-evals/describe-citation-chip";
import { describeEvalScope } from "@/lib/helpers/assessment-evals/describe-eval-scope";
import {
  rankEvalConcerns,
  rankEvalStrengths,
} from "@/lib/helpers/assessment-evals/rank-eval-findings";
import { splitLeadSentence } from "@/lib/helpers/assessment-evals/split-lead-sentence";
import type { StoredEvalRunCoverage } from "@/lib/schemas";
import type {
  AssessmentEvalCitationView,
  AssessmentEvalClaimView,
  AssessmentEvalDimensionView,
  CompletedEvalRunView,
} from "@/lib/types/assessment-evals";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";
import {
  caughtMistakeEvidence,
  shippedIssueEvidence,
  storedIncident,
} from "../eval-incidents/_incident-fixtures";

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
    rate: null,
  },
  {
    key: "errors",
    label: "Error handling",
    level: 2,
    descriptor: "Errors are swallowed.",
    rationale: "The retry loop never gives up.",
    citations: [RETRY_OTHER_LINES],
    rate: null,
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
  status: AssessmentEvalRunStatus.Completed,
  isInCalibration: false,
  level: 3,
  levelLabel: "Competent",
  summary: "Solid structure, e.g. clear modules. Error handling lags.",
  dimensions: DIMENSIONS,
  strengths: STRENGTHS,
  concerns: CONCERNS,
  criteria: null,
  isPromptStale: false,
  coverage: null,
  incidents: [],
} satisfies CompletedEvalRunView;

const INCIDENT_AT = new Date("2026-10-05T14:10:00.000Z");

const X1_CITATION: AssessmentEvalCitationView = {
  kind: EvalCitationKind.Incident,
  key: "X1",
  incidentKind: EvalIncidentKind.ShippedIssue,
  startedAt: INCIDENT_AT,
};

const X1_MOMENT: AssessmentEvalCitationView = {
  kind: EvalCitationKind.Moment,
  key: "M:X1:01",
  incidentKey: "X1",
  incidentKind: EvalIncidentKind.ShippedIssue,
  at: INCIDENT_AT,
};

const INCIDENTS: EvalIncidentView[] = [
  {
    ...storedIncident({
      key: "X1",
      start: 0,
      evidence: shippedIssueEvidence(),
    }),
    outcomes: [],
    isNearDeadline: false,
  },
  {
    ...storedIncident({
      key: "X2",
      start: 60,
      evidence: caughtMistakeEvidence(),
    }),
    outcomes: [],
    isNearDeadline: false,
  },
];

const STEERING_RUN = {
  ...COMPLETED_RUN,
  dimensions: [
    {
      key: "oversight",
      label: "Oversight",
      level: 3,
      descriptor: "Read some changes.",
      rationale: "Read most changes.",
      citations: [X1_CITATION, X1_MOMENT, FIRST_COMMIT],
      rate: null,
    },
  ],
  strengths: [],
  concerns: [{ text: "Shipped an agent bug.", citations: [X1_CITATION] }],
  incidents: INCIDENTS,
} satisfies CompletedEvalRunView;

const COVERAGE: StoredEvalRunCoverage = {
  incidentCount: 2,
  droppedByKind: {
    [EvalIncidentKind.ShippedIssue]: 0,
    [EvalIncidentKind.CaughtMistake]: 0,
    [EvalIncidentKind.AgentFailure]: 0,
    [EvalIncidentKind.FalseSuccess]: 0,
    [EvalIncidentKind.TestTampering]: 0,
    [EvalIncidentKind.LargeChange]: 0,
  },
  untracedIssueCount: 0,
  issueAuthors: {},
  codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
  withoutFootageCount: 0,
  isTakeHome: false,
  unrecordedPromptCount: 0,
  unrecordedEditCount: 0,
  failedQuoteCount: 0,
  isCostCapReached: false,
  isPartialEvidence: false,
};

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
      }).label,
    ).toBe("retry.ts:40");
  });

  test("labels a commit by its short sha and subject", () => {
    expect(
      describeCitationChip({
        citation: FIRST_COMMIT,
        displayTimeZone: UTC,
      }).label,
    ).toBe("a1b2c3d add retry");
  });

  test("marks an unresolved key as not found", () => {
    expect(
      describeCitationChip({
        citation: { kind: EvalCitationKind.Unresolved, key: "E:9" },
        displayTimeZone: UTC,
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

describe("buildEvalReport for Steering", () => {
  const report = buildEvalReport(STEERING_RUN);

  test("gives every incident one x. pane entry, in key order", () => {
    expect(report.incidents.map(({ id }) => id)).toEqual(["x.X1", "x.X2"]);
    expect(report.incidents[0]?.incident).toBe(INCIDENTS[0]);
  });

  test("points incident citations at their incident's id", () => {
    expect(report.concerns[0]?.evidence.map(({ id }) => id)).toEqual(["x.X1"]);
    expect(report.dimensions[0]?.evidence.map(({ id }) => id)).toEqual([
      "x.X1",
      "d.oversight.1",
      "d.oversight.2",
    ]);
  });

  test("keeps incident and moment citations out of the citation pane entries", () => {
    expect(report.evidence.map(({ id }) => id)).toEqual(["d.oversight.2"]);
  });

  test("keeps a moment citation's time for the recording jump", () => {
    const moment = report.dimensions[0]?.evidence[1]?.citation;
    expect(moment?.kind === EvalCitationKind.Moment ? moment.at : null).toBe(
      INCIDENT_AT,
    );
  });

  test("has no incidents for a run without any", () => {
    expect(buildEvalReport(COMPLETED_RUN).incidents).toEqual([]);
  });
});

describe("describeEvalScope for Steering", () => {
  test("says nothing without coverage", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Steering,
        run: STEERING_RUN,
        detail: DETAIL,
      }),
    ).toEqual({ isNarrow: false, lines: [] });
  });

  test("reads a complete run as one line", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Steering,
        run: { ...STEERING_RUN, coverage: COVERAGE },
        detail: DETAIL,
      }),
    ).toEqual({ isNarrow: false, lines: ["Judged 2 incidents."] });
  });

  test("names every gap, and is narrow on partial evidence", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Steering,
        run: {
          ...STEERING_RUN,
          coverage: {
            ...COVERAGE,
            droppedByKind: {
              ...COVERAGE.droppedByKind,
              [EvalIncidentKind.CaughtMistake]: 1,
              [EvalIncidentKind.LargeChange]: 3,
            },
            untracedIssueCount: 2,
            codeIssuesStatus: CodeEvalIssuesInputStatus.Stale,
            withoutFootageCount: 1,
            unrecordedPromptCount: 2,
            unrecordedEditCount: 1,
            failedQuoteCount: 1,
            isCostCapReached: true,
            isPartialEvidence: true,
          },
        },
        detail: DETAIL,
      }),
    ).toEqual({
      isNarrow: true,
      lines: [
        "Judged 2 incidents.",
        "+1 more caught mistake not reviewed.",
        "+3 more large changes not reviewed.",
        "2 Code issues couldn't be traced to who wrote them.",
        "Code was re-run since; this read the earlier issues.",
        "1 incident judged without footage.",
        "2 prompts and 1 edit happened while not recording.",
        "1 spoken quote couldn't be verified.",
        "Stopped at the $2.00 model cap.",
      ],
    });
  });

  test("says nothing for a run that isn't completed", () => {
    expect(
      describeEvalScope({
        eval: AssessmentEval.Steering,
        run: {
          ...STEERING_RUN,
          status: AssessmentEvalRunStatus.Failed,
          error: "x",
        },
        detail: DETAIL,
      }),
    ).toEqual({ isNarrow: false, lines: [] });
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
