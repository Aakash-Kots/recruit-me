import { CODE_REVIEW_OUTPUT_LIMITS } from "@/lib/constants/code-review";
import { EVAL_INCIDENT_SPOKEN_QUOTES_MAX } from "@/lib/constants/eval-incidents";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import {
  CodeIssueTraceStatus,
  EvalIncidentFilter,
  EvalIncidentKind,
  FailureResponse,
  HowNoticed,
  IncidentOutcome,
  IncidentRecordingStatus,
  TriState,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import { listIncidentMoments } from "@/lib/helpers/eval-incidents/eval-incident-evidence-key";
import type { StoredIncidentAnswers } from "@/lib/schemas";
import type { AssessmentEvalView } from "@/lib/types/assessment-evals";
import type {
  CodeIssueTrace,
  CodeIssueTraces,
  EvalIncidentView,
  FilterIncidentsInput,
  IncidentDimensionOutcome,
  IncidentRecordingReading,
  SteeringRateInput,
  SteeringRateWords,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SteeringRatePhrase = {
  /** The verb on the tile, such as "Recovered". */
  shortVerb: string;
  /** The verb in the scorecard, such as "Recovered from". */
  verb: string;
  noun: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEERING_RATE_PHRASES: Record<SteeringDimension, SteeringRatePhrase> = {
  [SteeringDimension.Oversight]: {
    shortVerb: "Reviewed",
    verb: "Reviewed",
    noun: "agent changes",
  },
  [SteeringDimension.CatchingMistakes]: {
    shortVerb: "Caught",
    verb: "Caught",
    noun: "mistakes",
  },
  [SteeringDimension.Recovery]: {
    shortVerb: "Recovered",
    verb: "Recovered from",
    noun: "failures",
  },
};

const NO_RATE_LINE = "Not enough incidents to rate";

const UNWATCHED_SUMMARIES: Record<
  Exclude<IncidentRecordingStatus, IncidentRecordingStatus.Observed>,
  string
> = {
  [IncidentRecordingStatus.Unrecorded]: "Not recorded",
  [IncidentRecordingStatus.Unavailable]: "Recording unavailable",
  [IncidentRecordingStatus.Failed]: "Recording check failed",
  [IncidentRecordingStatus.SkippedCostCap]: "Skipped: cost cap",
};

const TAKE_HOME_SUMMARY = "Take-home: not recorded";

const UNCHECKED_SUMMARY = "Recording not checked";

const UNSETTLED_SUMMARY = "The footage didn't settle what they did";

const UNRECORDED_STRETCH_NOTE = "Agent activity here wasn't recorded.";

// Footage exists for these, so the window start is worth a Watch even with no moment.
const STATUSES_WITH_FOOTAGE: readonly IncidentRecordingStatus[] = [
  IncidentRecordingStatus.Observed,
  IncidentRecordingStatus.Failed,
  IncidentRecordingStatus.SkippedCostCap,
];

const REVIEW_DEPTH_CLAUSES: Record<ReviewDepth, string | null> = {
  [ReviewDepth.None]: "didn't look at the change",
  [ReviewDepth.Glance]: "glanced at the change",
  [ReviewDepth.Read]: "read the change",
  [ReviewDepth.Verified]: "read and checked the change",
  [ReviewDepth.Unclear]: null,
};

const RAN_CODE_CLAUSES: Record<TriState, string | null> = {
  [TriState.Yes]: "ran the code",
  [TriState.No]: "didn't run the code",
  [TriState.Unclear]: null,
};

const HOW_NOTICED_CLAUSES: Record<HowNoticed, string | null> = {
  [HowNoticed.ReadDiff]: "noticed it reading the diff",
  [HowNoticed.RanCode]: "noticed it after running the code",
  [HowNoticed.SawError]: "noticed it from an error",
  [HowNoticed.AlreadyKnew]: "acted with no visible trigger",
  [HowNoticed.Unclear]: null,
};

const SAW_FAILURE_CLAUSES: Record<TriState, string | null> = {
  [TriState.Yes]: "saw the failure",
  [TriState.No]: "didn't see the failure",
  [TriState.Unclear]: null,
};

const FAILURE_RESPONSE_CLAUSES: Record<FailureResponse, string | null> = {
  [FailureResponse.Investigated]: "investigated",
  [FailureResponse.Reprompted]: "re-prompted",
  [FailureResponse.Ignored]: "ignored it",
  [FailureResponse.Unclear]: null,
};

const WORST_OUTCOME_ORDER: readonly IncidentOutcome[] = [
  IncidentOutcome.Missed,
  IncidentOutcome.Partial,
  IncidentOutcome.Good,
];

const FILTER_OUTCOMES: Record<EvalIncidentFilter, IncidentOutcome | null> = {
  [EvalIncidentFilter.All]: null,
  [EvalIncidentFilter.Missed]: IncidentOutcome.Missed,
  [EvalIncidentFilter.Partial]: IncidentOutcome.Partial,
  [EvalIncidentFilter.Good]: IncidentOutcome.Good,
  [EvalIncidentFilter.Unknown]: IncidentOutcome.Unknown,
};

const IN_FLIGHT_STATUSES: readonly AssessmentEvalRunStatus[] = [
  AssessmentEvalRunStatus.Pending,
  AssessmentEvalRunStatus.Running,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSteeringDimension(key: string): SteeringDimension | null {
  return (
    Object.values(SteeringDimension).find((dimension) => dimension === key) ??
    null
  );
}

/** The id an eval report's evidence pane selects an incident by, such as `x.X3`. */
export function toIncidentEvidenceId(incidentKey: string): string {
  return `x.${incidentKey}`;
}

// Code's issue ids are 1-based positions (`I1`, `I2`), and its concerns are its
// first issues in that order, so an issue's position names its concern.
/** The evidence id of the first citation of the Code concern an issue became, or null when it isn't a concern. */
export function toIssueConcernEvidenceId(issueId: string): string | null {
  const match = /^I(\d+)$/.exec(issueId);
  if (match?.[1] === undefined) return null;
  const position = Number(match[1]) - 1;
  return position < CODE_REVIEW_OUTPUT_LIMITS.maxFindings
    ? `c.${position}.0`
    : null;
}

/** One Steering dimension's rate in words, or null for another eval's dimension or no rate. */
export function describeSteeringRate({
  key,
  rate,
}: SteeringRateInput): SteeringRateWords | null {
  const dimension = toSteeringDimension(key);
  if (dimension === null || rate === null) return null;
  const phrase = STEERING_RATE_PHRASES[dimension];
  return {
    headline:
      rate.counted === 0
        ? `No ${phrase.noun} to rate`
        : `${phrase.verb} ${rate.good} of ${rate.counted} ${phrase.noun}`,
    partialNote: rate.partial > 0 ? `${rate.partial} partly` : null,
    unknownNote: rate.unknown > 0 ? `${rate.unknown} couldn't be judged` : null,
  };
}

/** A Steering run's rates as one tile line, leaving out dimensions with nothing counted. */
export function describeSteeringRateLine(
  dimensions: readonly SteeringRateInput[],
): string {
  const parts = dimensions.flatMap(({ key, rate }) => {
    const dimension = toSteeringDimension(key);
    if (dimension === null || rate === null || rate.counted === 0) return [];
    return [
      `${STEERING_RATE_PHRASES[dimension].shortVerb} ${rate.good} of ${rate.counted}`,
    ];
  });
  return parts.length === 0 ? NO_RATE_LINE : parts.join(" · ");
}

function joinClauses(clauses: readonly (string | null)[]): string {
  const sentence = clauses
    .filter((clause): clause is string => clause !== null)
    .join(" and ");
  if (sentence === "") return UNSETTLED_SUMMARY;
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;
}

function describeObservedAnswers(answers: StoredIncidentAnswers): string {
  switch (answers.kind) {
    case EvalIncidentKind.ShippedIssue:
    case EvalIncidentKind.LargeChange:
      return joinClauses([
        REVIEW_DEPTH_CLAUSES[answers.reviewDepth.value],
        RAN_CODE_CLAUSES[answers.ranCode.value],
      ]);
    case EvalIncidentKind.TestTampering:
      return joinClauses([REVIEW_DEPTH_CLAUSES[answers.reviewDepth.value]]);
    case EvalIncidentKind.CaughtMistake:
      return joinClauses([HOW_NOTICED_CLAUSES[answers.howNoticed.value]]);
    case EvalIncidentKind.AgentFailure:
    case EvalIncidentKind.FalseSuccess:
      return joinClauses([
        SAW_FAILURE_CLAUSES[answers.sawFailure.value],
        FAILURE_RESPONSE_CLAUSES[answers.response],
      ]);
  }
}

/** What the recording showed the candidate do at one incident, or why it can't say. */
export function describeIncidentRecording(
  incident: StoredEvalIncident,
): IncidentRecordingReading {
  const { recording } = incident;
  if (recording === null) {
    return {
      summary: UNCHECKED_SUMMARY,
      unrecordedNote: null,
      quotes: [],
      watchTimes: [],
    };
  }
  const momentTimes = [
    ...new Set(listIncidentMoments(incident).map((moment) => moment.at)),
  ]
    .map((at) => new Date(at))
    .toSorted((a, b) => a.getTime() - b.getTime());
  const fallbackTimes = STATUSES_WITH_FOOTAGE.includes(recording.status)
    ? [new Date(recording.windowStart)]
    : [];
  return {
    summary:
      recording.status === IncidentRecordingStatus.Observed
        ? describeObservedAnswers(recording.answers)
        : recording.status === IncidentRecordingStatus.Unavailable &&
            recording.reason === AssessmentEvalSettleReason.TakeHome
          ? TAKE_HOME_SUMMARY
          : UNWATCHED_SUMMARIES[recording.status],
    unrecordedNote: recording.inUnrecordedStretch
      ? UNRECORDED_STRETCH_NOTE
      : null,
    quotes:
      recording.status === IncidentRecordingStatus.Observed
        ? recording.spokenAloud
            .slice(0, EVAL_INCIDENT_SPOKEN_QUOTES_MAX)
            .map((spoken) => spoken.quote)
        : [],
    watchTimes: momentTimes.length > 0 ? momentTimes : fallbackTimes,
  };
}

/** An incident's worst counted outcome, missed before partial before good; null with none counted. */
export function toWorstIncidentOutcome(
  outcomes: readonly IncidentDimensionOutcome[],
): IncidentOutcome | null {
  return (
    WORST_OUTCOME_ORDER.find((worst) =>
      outcomes.some(({ outcome }) => outcome === worst),
    ) ?? null
  );
}

/** The incident filter a `?incidents=` value names, or All for anything else. */
export function toEvalIncidentFilter(value: string | null): EvalIncidentFilter {
  return (
    Object.values(EvalIncidentFilter).find((filter) => filter === value) ??
    EvalIncidentFilter.All
  );
}

function matchesIncidentFilter(
  incident: EvalIncidentView,
  filter: EvalIncidentFilter,
): boolean {
  const outcome = FILTER_OUTCOMES[filter];
  return (
    outcome === null ||
    incident.outcomes.some((entry) => entry.outcome === outcome)
  );
}

/** The incidents with at least one dimension that came out the filter's outcome. */
export function filterIncidents({
  incidents,
  filter,
}: FilterIncidentsInput): EvalIncidentView[] {
  return incidents.filter((incident) =>
    matchesIncidentFilter(incident, filter),
  );
}

/** How many incidents each filter chip would list. */
export function countIncidentsByFilter(
  incidents: readonly EvalIncidentView[],
): Record<EvalIncidentFilter, number> {
  const count = (filter: EvalIncidentFilter) =>
    incidents.filter((incident) => matchesIncidentFilter(incident, filter))
      .length;
  return {
    [EvalIncidentFilter.All]: incidents.length,
    [EvalIncidentFilter.Missed]: count(EvalIncidentFilter.Missed),
    [EvalIncidentFilter.Partial]: count(EvalIncidentFilter.Partial),
    [EvalIncidentFilter.Good]: count(EvalIncidentFilter.Good),
    [EvalIncidentFilter.Unknown]: count(EvalIncidentFilter.Unknown),
  };
}

// Candidate- and starter-written issues aren't incidents, so the author comes
// from `issueAuthors`, and only the incident key from the incident list.
/** Who wrote each of Code's issues, from the board's Steering view; null when Steering isn't enabled. */
export function toCodeIssueTraces(
  steering: AssessmentEvalView | null,
): CodeIssueTraces {
  const run = steering?.run ?? null;
  if (run === null) return { status: CodeIssueTraceStatus.None };
  if (IN_FLIGHT_STATUSES.includes(run.status)) {
    return { status: CodeIssueTraceStatus.Tracing };
  }
  if (
    run.status !== AssessmentEvalRunStatus.Completed ||
    run.coverage === null
  ) {
    return { status: CodeIssueTraceStatus.None };
  }
  const { incidents } = run;
  return {
    status: CodeIssueTraceStatus.Traced,
    byIssueId: Object.fromEntries(
      Object.entries(run.coverage.issueAuthors).map(
        ([issueId, author]): [string, CodeIssueTrace] => [
          issueId,
          {
            author,
            incidentKey:
              incidents.find(
                ({ evidence }) =>
                  evidence.kind === EvalIncidentKind.ShippedIssue &&
                  evidence.issueId === issueId,
              )?.key ?? null,
          },
        ],
      ),
    ),
  };
}
