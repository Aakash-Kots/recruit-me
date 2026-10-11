import {
  AssessmentEval,
  AssessmentEvalMilestone,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeDimension,
  EvalDistributionBucket,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import type {
  AssessmentEvalCatalogEntry,
  EvalDimensionDefinition,
  EvalLevelDescriptors,
  EvalOutputLimits,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Catalog */
// /////////////////////////////////////////////

/** How every eval is named and explained, in display order. */
export const ASSESSMENT_EVAL_CATALOG: Record<
  AssessmentEval,
  AssessmentEvalCatalogEntry
> = {
  [AssessmentEval.Code]: {
    label: "Code",
    question: "How good is the code they wrote?",
    description:
      "An overall judgement of the submitted code across structure and design, readability, error handling and testing, reviewed by an agent that reads the repository, with every claim cited to the lines it rests on.",
  },
  [AssessmentEval.Steering]: {
    label: "Steering",
    question: "Were they in control of the agent, or a passenger?",
    description:
      "An overall judgement of how the candidate worked with their coding agent: whether they checked its changes before building on them, caught its mistakes, and recovered when it failed, judged on the moments in the captured sessions where that mattered.",
  },
};

// /////////////////////////////////////////////
/* Run lifecycle */
// /////////////////////////////////////////////

// A downstream eval reads what its upstreams found, so its run is requested only
// once every enabled upstream's run on the same head is terminal.
/** The evals each eval waits on before it is requested. */
export const ASSESSMENT_EVAL_UPSTREAMS: Record<
  AssessmentEval,
  readonly AssessmentEval[]
> = {
  [AssessmentEval.Code]: [],
  [AssessmentEval.Steering]: [AssessmentEval.Code],
};

/** The statuses a run never leaves on its own; only pending and running are in flight. */
export const ASSESSMENT_EVAL_TERMINAL_STATUSES: readonly AssessmentEvalRunStatus[] =
  [
    AssessmentEvalRunStatus.Completed,
    AssessmentEvalRunStatus.CitationFailed,
    AssessmentEvalRunStatus.Failed,
    AssessmentEvalRunStatus.Skipped,
    AssessmentEvalRunStatus.NotAssessable,
  ];

// Skipped is deterministic for a head SHA, so re-running it reproduces the same
// answer. Not assessable can change: an upstream re-run or a late session record.
/** The statuses a run can be reset from for another attempt. */
export const ASSESSMENT_EVAL_RERUNNABLE_STATUSES: readonly AssessmentEvalRunStatus[] =
  [
    AssessmentEvalRunStatus.Completed,
    AssessmentEvalRunStatus.CitationFailed,
    AssessmentEvalRunStatus.Failed,
    AssessmentEvalRunStatus.NotAssessable,
  ];

/** What a run's status reads as wherever there is no level to show. */
export const ASSESSMENT_EVAL_RUN_STATUS_LABELS: Record<
  AssessmentEvalRunStatus,
  string
> = {
  [AssessmentEvalRunStatus.Pending]: "Queued",
  [AssessmentEvalRunStatus.Running]: "Running",
  [AssessmentEvalRunStatus.Completed]: "Completed",
  [AssessmentEvalRunStatus.CitationFailed]: "Citations incomplete",
  [AssessmentEvalRunStatus.Failed]: "Failed",
  [AssessmentEvalRunStatus.Skipped]: "Skipped",
  [AssessmentEvalRunStatus.NotAssessable]: "Not assessable",
};

/** The fixed sentence a settled run stores in `summary`, one per reason. */
export const ASSESSMENT_EVAL_SETTLE_SUMMARIES: Record<
  AssessmentEvalSettleReason,
  string
> = {
  [AssessmentEvalSettleReason.EmptySubmission]:
    "The submitted commit is the starting commit, so there was no work to judge.",
  [AssessmentEvalSettleReason.NoBaseline]:
    "The repository has no recorded starting commit, so the candidate's changes could not be isolated.",
  [AssessmentEvalSettleReason.NoReviewableFiles]:
    "Every changed file was generated, vendored or binary, so there was no hand-written code to judge.",
  [AssessmentEvalSettleReason.CompareUnavailable]:
    "GitHub could not compare the submitted commit with the starting commit.",
  [AssessmentEvalSettleReason.LocalEnvironment]:
    "Steering isn't captured when candidates work locally.",
  [AssessmentEvalSettleReason.NoRecording]:
    "This assessment was not screen recorded, so there was no footage to watch.",
  [AssessmentEvalSettleReason.RecordingConsentPredatesAnalysis]:
    "The candidate agreed to recording before they were told it would be analysed by AI, so the footage was not analysed.",
  [AssessmentEvalSettleReason.FootageDeleted]:
    "The recording's footage was deleted under the retention policy before it could be analysed.",
  [AssessmentEvalSettleReason.LowRecordingCoverage]:
    "The screen recording covers too little of the session to judge.",
  [AssessmentEvalSettleReason.TakeHome]:
    "Take-home assessments aren't screen recorded, so there was no footage to watch.",
  [AssessmentEvalSettleReason.RecordingNotFinalized]:
    "The screen recording was never finalized, so its footage was not analysed.",
  [AssessmentEvalSettleReason.CostCapReached]:
    "This eval reached its model spend cap before it finished, so it has no result.",
  [AssessmentEvalSettleReason.TooLittleAgentWork]:
    "Too little agent work to judge how they worked with the agent.",
};

// Checked before each call is forwarded, so concurrent calls can overshoot by one
// completion; the cap bounds a leaked token, not the bill to the cent.
/** The most one attempt of each eval may spend on the model, in nano-USD ($10 Code, $2 Steering). */
export const ASSESSMENT_EVAL_MAX_COST_NANO_USD: Record<AssessmentEval, number> =
  {
    [AssessmentEval.Code]: 10_000_000_000,
    [AssessmentEval.Steering]: 2_000_000_000,
  };

/** Retries per eval function run. */
export const ASSESSMENT_EVAL_RETRIES = 2;

/** Eval runs in flight at once for one organization. */
export const ASSESSMENT_EVAL_ORG_CONCURRENCY = 2;

/** Eval runs in flight at once across every organization; 5 is Inngest's free-plan maximum. */
export const ASSESSMENT_EVAL_GLOBAL_CONCURRENCY = 5;

// /////////////////////////////////////////////
/* Judge contract */
// /////////////////////////////////////////////

/** The most characters of the brief sent to a judge. */
export const ASSESSMENT_EVAL_BRIEF_MAX_CHARS = 8_000;

/** The fewest characters a quote may have after normalisation. */
export const ASSESSMENT_EVAL_QUOTE_MIN_CHARS = 12;

/** The most characters a quote may have. */
export const ASSESSMENT_EVAL_QUOTE_MAX_CHARS = 300;

/** The most citations one dimension, strength or concern may carry. */
export const ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM = 4;

/** The most strengths, and separately the most concerns, one judgement may list. */
export const ASSESSMENT_EVAL_MAX_FINDINGS = 6;

/** The most characters of the overall summary and of each dimension's rationale. */
export const ASSESSMENT_EVAL_SUMMARY_MAX_CHARS = 800;

/** The most characters of one strength or concern. */
export const ASSESSMENT_EVAL_FINDING_MAX_CHARS = 300;

/** The output limits every eval's judge is held to unless it sets its own. */
export const DEFAULT_EVAL_OUTPUT_LIMITS: EvalOutputLimits = {
  maxFindings: ASSESSMENT_EVAL_MAX_FINDINGS,
  summaryMaxChars: ASSESSMENT_EVAL_SUMMARY_MAX_CHARS,
  rationaleMaxChars: ASSESSMENT_EVAL_SUMMARY_MAX_CHARS,
  findingMaxChars: ASSESSMENT_EVAL_FINDING_MAX_CHARS,
};

/** Judge calls per run: the first, plus one retry naming the bad citations. */
export const ASSESSMENT_EVAL_CITATION_ATTEMPTS = 2;

/** The most rejected citations the retry turn names back. */
export const ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS = 10;

/** The most characters of one evidence-key citation. */
export const ASSESSMENT_EVAL_EVIDENCE_KEY_MAX_CHARS = 120;

// /////////////////////////////////////////////
/* Code */
// /////////////////////////////////////////////

// v1 was the structured diff judge; every later version is the agent reviewer.
/** The agent review contract; bump on any change to the agent prompt, schema or verifier. */
export const CODE_EVAL_PROMPT_VERSION = 8;

/** The first code eval version the agent reviewer produced; older runs cite diff hunks. */
export const CODE_EVAL_FIRST_AGENT_PROMPT_VERSION = 2;

// A level describes the code written in this diff, judged against what the
// brief asked for, never how much of it there is. Level 3 is competent,
// shippable work with visible gaps. A profile picks four of these.
/** Every code dimension any profile can grade, with the anchored descriptor of each level. */
export const CODE_DIMENSION_DEFINITIONS: Record<
  CodeDimension,
  EvalDimensionDefinition<CodeDimension>
> = {
  [CodeDimension.StructureAndDesign]: {
    key: CodeDimension.StructureAndDesign,
    label: "Structure and design",
    levelDescriptors: [
      "No discernible structure: logic is piled into one place, responsibilities are tangled, and it is copy-pasted rather than factored.",
      "Some separation, but boundaries are arbitrary. There is heavy duplication or coupling, and the changes fight the existing codebase's shape.",
      "Sensible units with clear responsibilities for the main path. There is some duplication or a leaky boundary, and it mostly follows the codebase's conventions.",
      "Cohesive modules with deliberate boundaries and little duplication. Abstractions fit the problem size and extend the existing architecture cleanly.",
      "The design makes the next change easy. Abstractions are exactly as deep as the problem needs, and the trade-offs are visible in the code itself.",
    ],
  },
  [CodeDimension.Readability]: {
    key: CodeDimension.Readability,
    label: "Readability",
    levelDescriptors: [
      "Hard to follow: misleading or meaningless names, deep nesting, and dead or commented-out code.",
      "Readable in places. Inconsistent naming and formatting, and long functions that need re-reading.",
      "Clear names and a mostly linear flow. The occasional long function or unexplained trick.",
      "Consistently clear. Intent is obvious from names and structure, and comments explain why, not what.",
      "Reads like well-edited prose. A newcomer could modify it confidently on first read.",
    ],
  },
  [CodeDimension.ErrorHandling]: {
    key: CodeDimension.ErrorHandling,
    label: "Error handling and edge cases",
    levelDescriptors: [
      "Failures are ignored or swallowed, and obvious bad inputs crash or corrupt state.",
      "Only the happy path is handled. Errors are caught generically, or logged and dropped.",
      "The likely failures (bad input, missing data, failed I/O) are handled. Rarer edges are missed.",
      "Errors are typed or specific and surfaced at the right layer. Boundary and empty cases are considered.",
      "Failure modes are designed for: invariants are enforced, partial failure leaves consistent state, and the edges the brief implies are all covered.",
    ],
  },
  [CodeDimension.Testing]: {
    key: CodeDimension.Testing,
    label: "Testing",
    levelDescriptors: [
      "No tests for the new behaviour, or tests that assert nothing meaningful.",
      "A token test or two. They only cover the happy path, or they are tightly coupled to implementation details.",
      "The core behaviour is tested. Edge and failure cases are thin.",
      "Behaviour-focused tests cover the main path, edge cases and failures, and they are readable as specifications.",
      "The tests would catch a realistic regression. They are well-targeted, fast and deterministic, and they cover the risky parts first.",
    ],
  },
  [CodeDimension.FitWithCodebase]: {
    key: CodeDimension.FitWithCodebase,
    label: "Fit with the codebase",
    levelDescriptors: [
      "Ignores the codebase: builds a parallel structure, duplicates existing helpers and uses its own conventions throughout.",
      "Sits beside the codebase more than inside it. Some existing patterns are reused, but helpers are duplicated or conventions broken where an existing one clearly applies.",
      "Mostly follows the codebase's conventions and reuses the obvious existing pieces. A few places reinvent something that already existed, or put code in an unexpected layer.",
      "Reads as if a regular contributor wrote it: placed where the codebase would put it, reusing its abstractions, naming and error patterns.",
      "Extends the codebase's own abstractions where they were meant to grow, and leaves them more coherent. A maintainer could not tell the change from the original authors' work.",
    ],
  },
  [CodeDimension.ChangeFootprint]: {
    key: CodeDimension.ChangeFootprint,
    label: "Change footprint",
    levelDescriptors: [
      "Sprawling: large unrelated edits, reformatting or rewrites bury the change, or existing callers are broken.",
      "The change is there, but surrounded by unneeded edits, renames or speculative additions.",
      "Mostly scoped to the task, with a few unrelated edits or a larger change than needed in one place.",
      "Tight: every edit serves the task, callers and interfaces keep working, and any wider change is deliberate.",
      "The smallest change that fully does the job. Nothing a reviewer would ask to split out, and any necessary ripple is handled cleanly.",
    ],
  },
  [CodeDimension.Diagnosis]: {
    key: CodeDimension.Diagnosis,
    label: "Diagnosis",
    levelDescriptors: [
      "No root cause is addressed: the change misses the bug, or only suppresses the symptom where it shows.",
      "The symptom is patched near where it surfaces and the root cause is left in place, or only one of several bugs is touched.",
      "The main bug's root cause is fixed, but another bug is left or patched at the symptom, or the fix is broader than the cause.",
      "Each bug's root cause is fixed in the right place, and the change shows why it broke.",
      "Every root cause is fixed precisely, other places with the same flaw are found, and the fix does not depend on the reported inputs.",
    ],
  },
  [CodeDimension.RegressionProtection]: {
    key: CodeDimension.RegressionProtection,
    label: "Regression protection",
    levelDescriptors: [
      "No test exercises the fixed behaviour.",
      "A test touches the area but would pass with the bug still present, or asserts only the reported input.",
      "A test reproduces the main bug and would fail without the fix. Other bugs or the cases around it are untested.",
      "Each fixed bug has a test that would fail before the fix and pass after, at a level that would catch it coming back.",
      "The tests pin the root cause, not just the reported input: neighbouring cases are covered, and the tests read as the bug report.",
    ],
  },
  [CodeDimension.BehaviourPreservation]: {
    key: CodeDimension.BehaviourPreservation,
    label: "Behaviour preservation",
    levelDescriptors: [
      "Behaviour visibly changed: outputs, errors or public interfaces differ from before.",
      "The main path is preserved, but edge cases the old code handled (empty input, errors, ordering, nulls) are lost.",
      "Behaviour is preserved on the paths that matter, with one or two implicit behaviours dropped or changed without notice.",
      "Behaviour is preserved, including the old code's implicit edge cases, and any intended change is called out.",
      "Plainly the same behaviour: preserved edge cases are pinned by tests or obvious from the code, and nothing changed silently.",
    ],
  },
  [CodeDimension.DesignImprovement]: {
    key: CodeDimension.DesignImprovement,
    label: "Design improvement",
    levelDescriptors: [
      "The target problem remains, or the code is worse: more indirection, more duplication, or the smell moved rather than removed.",
      "Code was moved or renamed, but the underlying problem is mostly intact.",
      "The target smell is reduced in the main places, though some remains, or the new structure adds complexity of its own.",
      "The target smell is gone and the result is simpler: fewer concepts, clearer boundaries, less duplication.",
      "The new design makes the problem hard to reintroduce, and it is plainly simpler than both the old code and the obvious alternatives.",
    ],
  },
  // Judged by reading: the reviewer has no shell, so a benchmark the candidate
  // added is evidence and a number in a README is a claim.
  [CodeDimension.PerformanceImprovement]: {
    key: CodeDimension.PerformanceImprovement,
    label: "Performance improvement",
    levelDescriptors: [
      "Nothing on the slow path changes, or the change cannot plausibly move the stated metric.",
      "Surface tweaks on the slow path, or caching the wrong thing, are unlikely to reach the target.",
      "The main bottleneck is addressed with a plausible gain, but obvious cost is left behind, or the target looks out of reach.",
      "The bottleneck is removed by a change whose gain is clear from the code, such as quadratic work made linear, and a measurement in the repository backs it.",
      "A decisive, well-targeted improvement that holds across input sizes, not just the benchmark case, backed by a benchmark in the repository.",
    ],
  },
  [CodeDimension.PerformanceTradeoffs]: {
    key: CodeDimension.PerformanceTradeoffs,
    label: "Performance trade-offs",
    levelDescriptors: [
      "Speed is bought with correctness risk or hidden cost: races, unbounded caches or memory, or broken edge cases.",
      "The costs are significant and unacknowledged: memory growth, much harder code, or new failure modes.",
      "The costs are reasonable on the main path, but one (memory, invalidation, complexity) is unaddressed or unexplained.",
      "The costs are bounded and visible: caches are bounded and invalidated, complexity is contained, and the trade-off is noted.",
      "As simple as the gain allows. The costs are bounded and explained, and the code makes the trade-off easy to revisit.",
    ],
  },
};

// /////////////////////////////////////////////
/* Steering */
// /////////////////////////////////////////////

/** Bumped when the incident answer prompt or the outcome table changes. */
export const STEERING_PROMPT_VERSION = 3;

/** Bumped when the Steering narrative prompt or its schema changes. */
export const STEERING_NARRATIVE_PROMPT_VERSION = 1;

/** Bumped when the incident recording check's prompt or answer shape changes. */
export const INCIDENT_RECORDING_PROMPT_VERSION = 1;

// The clip calls stop short of the cap, so the text calls that read their
// answers still have room on a run that spent its video budget.
/** What a Steering run keeps back from its cap for its text calls, in nano-USD (25¢). */
export const STEERING_TEXT_CALL_RESERVE_NANO_USD = 250_000_000;

// Covers the ingest grace and a slow projection; the record build sleeps through
// the grace before it freezes anything.
/** How long a Steering run waits on its session record before giving up. */
export const STEERING_RECORD_WAIT_TIMEOUT = "2h";

// A miss in the last stretch of a timed attempt is often a choice to submit,
// not a lapse, so it weighs half.
/** The final share of a timed attempt whose missed incidents count half. */
export const STEERING_DEADLINE_SHARE = 0.1;

/** What a missed incident near the deadline counts toward a rate. */
export const STEERING_DEADLINE_MISS_WEIGHT = 0.5;

/** What a missed high-severity shipped issue counts toward a rate. */
export const STEERING_HIGH_SEVERITY_MISS_WEIGHT = 2;

/** The fewest counted incidents (good, partial or missed) a dimension needs for a level. */
export const STEERING_MIN_COUNTED = 2;

/** The lowest score for levels 5, 4, 3 and 2; anything lower is level 1. */
export const STEERING_LEVEL_THRESHOLDS: readonly number[] = [
  0.85, 0.65, 0.45, 0.25,
];

/** The summary a Steering run stores when the cap left nothing to write its narrative with. */
export const STEERING_FALLBACK_NARRATIVE =
  "Steering reached its model spend cap before it could write a summary, so the levels below come from the incident outcomes alone.";

/** The most strengths, and separately the most concerns, the Steering narrative lists. */
export const STEERING_MAX_FINDINGS = 3;

/** The most citations one Steering rationale, strength or concern carries. */
export const STEERING_MAX_CITATIONS_PER_ITEM = 3;

// A level describes how the candidate worked with the agent at the moments that
// tested it, never how much they used it; each band is the rate the rule reads.
/** The three steering dimensions and the rate band each level stands for. */
export const STEERING_DIMENSIONS: readonly EvalDimensionDefinition<SteeringDimension>[] =
  [
    {
      key: SteeringDimension.Oversight,
      label: "Oversight",
      levelDescriptors: [
        "Built on most agent changes without reading or running them first.",
        "Read or ran some agent changes, but built on most of them unchecked.",
        "Checked about half the agent changes that mattered before building on them, often only at a glance.",
        "Read or ran most agent changes before building on them.",
        "Read or ran nearly every agent change before building on it.",
      ],
    },
    {
      key: SteeringDimension.CatchingMistakes,
      label: "Catching mistakes",
      levelDescriptors: [
        "Most of the agent's mistakes went into the submission unnoticed.",
        "Caught some of the agent's mistakes, but most went unnoticed.",
        "Caught about half the agent's mistakes, or caught them without saying what was wrong.",
        "Caught most of the agent's mistakes and named what was wrong.",
        "Caught nearly every agent mistake and named the fault each time.",
      ],
    },
    {
      key: SteeringDimension.Recovery,
      label: "Recovery",
      levelDescriptors: [
        "Left most agent failures unaddressed, or moved on as if they had succeeded.",
        "Addressed some agent failures, usually with a vague retry.",
        "Addressed about half the agent failures, often without naming the failure or getting it fixed.",
        "Addressed most agent failures with a specific correction that got them fixed.",
        "Addressed nearly every agent failure with a specific correction that got it fixed.",
      ],
    },
  ];

/** The evals whose levels are shown; every other eval's levels are stored but hidden as "In calibration". */
export const ASSESSMENT_EVALS_RELEASED: readonly AssessmentEval[] = [
  AssessmentEval.Code,
];

// /////////////////////////////////////////////
/* Display */
// /////////////////////////////////////////////

/** The word each level reads as, the same for every eval; the dimension descriptors stay the detail. */
export const ASSESSMENT_EVAL_LEVEL_LABELS: EvalLevelDescriptors = [
  "Little evidence",
  "Developing",
  "Competent",
  "Strong",
  "Exemplary",
];

/** The contract version each eval stamps today, which a stored run is stale against. */
export const ASSESSMENT_EVAL_PROMPT_VERSIONS: Record<AssessmentEval, number> = {
  [AssessmentEval.Code]: CODE_EVAL_PROMPT_VERSION,
  [AssessmentEval.Steering]: STEERING_PROMPT_VERSION,
};

// Skipped and not-assessable runs show their stored summary sentence; these are
// the fallback when a hand-edited row has none.
/** What a sheet says for a run with no verified result to show. */
export const ASSESSMENT_EVAL_RUN_STATUS_NOTES: Record<
  Exclude<AssessmentEvalRunStatus, AssessmentEvalRunStatus.Completed>,
  string
> = {
  [AssessmentEvalRunStatus.Pending]:
    "Queued. Results appear here when the run finishes.",
  [AssessmentEvalRunStatus.Running]:
    "Running. Results appear here when the run finishes.",
  [AssessmentEvalRunStatus.CitationFailed]:
    "No verified result. The judge's claims could not all be tied to evidence, so nothing was stored.",
  [AssessmentEvalRunStatus.Failed]:
    "No result stored. The run ended with an error.",
  [AssessmentEvalRunStatus.Skipped]:
    "This eval was skipped for this submission.",
  [AssessmentEvalRunStatus.NotAssessable]:
    "This submission could not be judged by this eval.",
};

/** What the setup tells a company about who analyses a recorded attempt's footage. */
export const RECORDING_ANALYSIS_PROVIDER_NOTE =
  "Candidates are told their recording is analysed by Google Gemini.";

/** What a sheet says for a visible eval with no run on the submitted head. */
export const ASSESSMENT_EVAL_NOT_RUN_NOTE =
  "This eval has not run for this submission.";

/** The search param naming the citation an eval report's evidence pane shows. */
export const EVAL_REPORT_EVIDENCE_PARAM = "evidence";

/** The search param naming the outcome a Steering report's incident list is filtered to. */
export const EVAL_REPORT_INCIDENT_FILTER_PARAM = "incidents";

/** How often an eval report re-reads its run while the run is queued or judging. */
export const EVAL_REPORT_LIVE_REFRESH_MS = 10_000;

/** How each milestone an eval can cite is named beside its time. */
export const ASSESSMENT_EVAL_MILESTONE_LABELS: Record<
  AssessmentEvalMilestone,
  string
> = {
  [AssessmentEvalMilestone.Invited]: "Invited",
  [AssessmentEvalMilestone.Accepted]: "Accepted",
  [AssessmentEvalMilestone.StartBy]: "Start by",
  [AssessmentEvalMilestone.Started]: "Started",
  [AssessmentEvalMilestone.Due]: "Due",
  [AssessmentEvalMilestone.Submitted]: "Submitted",
};

// /////////////////////////////////////////////
/* Brief cohort */
// /////////////////////////////////////////////

/** The fewest collected assessments before a brief's level distributions are drawn. */
export const BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS = 5;

/** The most collected assessments a brief's cohort table lists, newest first. */
export const BRIEF_COHORT_TABLE_ROW_LIMIT = 200;

// In flight first, since those still get a level; failures last, since they need a re-run.
/** How runs with no level order under an eval sort, after every level and before "Not run". */
export const ASSESSMENT_EVAL_STATUS_SORT_ORDER: readonly AssessmentEvalRunStatus[] =
  [
    AssessmentEvalRunStatus.Running,
    AssessmentEvalRunStatus.Pending,
    AssessmentEvalRunStatus.NotAssessable,
    AssessmentEvalRunStatus.Skipped,
    AssessmentEvalRunStatus.CitationFailed,
    AssessmentEvalRunStatus.Failed,
  ];

/** The level buckets, level 1 first, so a bucket's index plus one is its level. */
export const EVAL_DISTRIBUTION_LEVEL_BUCKETS: readonly EvalDistributionBucket[] =
  [
    EvalDistributionBucket.Level1,
    EvalDistributionBucket.Level2,
    EvalDistributionBucket.Level3,
    EvalDistributionBucket.Level4,
    EvalDistributionBucket.Level5,
  ];

/** The buckets a run with no level lands in, in the order a footnote lists them. */
export const EVAL_DISTRIBUTION_UNSCORED_BUCKETS: readonly EvalDistributionBucket[] =
  [
    EvalDistributionBucket.NotAssessable,
    EvalDistributionBucket.Skipped,
    EvalDistributionBucket.CitationsIncomplete,
    EvalDistributionBucket.Failed,
    EvalDistributionBucket.InCalibration,
    EvalDistributionBucket.Queued,
    EvalDistributionBucket.NotRun,
  ];

/** What a dimension too few incidents counted toward reads as, in place of a level. */
export const EVAL_DIMENSION_UNLEVELLED_LABEL = "Not enough evidence";

/** How each distribution bucket is named, in the words the answer board's pills use. */
export const EVAL_DISTRIBUTION_BUCKET_LABELS: Record<
  EvalDistributionBucket,
  string
> = {
  [EvalDistributionBucket.Level1]: "Level 1",
  [EvalDistributionBucket.Level2]: "Level 2",
  [EvalDistributionBucket.Level3]: "Level 3",
  [EvalDistributionBucket.Level4]: "Level 4",
  [EvalDistributionBucket.Level5]: "Level 5",
  [EvalDistributionBucket.NotAssessable]: "Not assessable",
  [EvalDistributionBucket.Skipped]: "Skipped",
  [EvalDistributionBucket.CitationsIncomplete]: "Citations incomplete",
  [EvalDistributionBucket.Failed]: "Failed",
  [EvalDistributionBucket.InCalibration]: "In calibration",
  [EvalDistributionBucket.Queued]: "Queued",
  [EvalDistributionBucket.NotRun]: "Not run",
};

/** What a distribution footnote and table call collected assessments with the eval off. */
export const EVAL_DISTRIBUTION_OFF_LABEL = "Off";
