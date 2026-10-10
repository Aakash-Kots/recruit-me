import {
  STEERING_DEADLINE_MISS_WEIGHT,
  STEERING_DEADLINE_SHARE,
  STEERING_DIMENSIONS,
  STEERING_HIGH_SEVERITY_MISS_WEIGHT,
  STEERING_LEVEL_THRESHOLDS,
  STEERING_MIN_COUNTED,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeEvalIssueSeverity,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
  IncidentAnswerSpecificity,
  IncidentOutcome,
  IncidentRecordingStatus,
  TriState,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import type {
  StoredEvalRunCoverage,
  StoredIncidentAnswers,
} from "@/lib/schemas";
import type { StoredEvalDimensionRate } from "@/lib/types/assessment-evals";
import type {
  ComputeSteeringLevelsInput,
  EvalIncidentView,
  IncidentDimensionOutcome,
  IsNearDeadlineInput,
  ScoredSteeringRun,
  SteeringAttemptTiming,
  SteeringDimensionLevel,
  StoredEvalIncident,
  ToSteeringCoverageInput,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FootageAnswers = {
  reviewDepth: ReviewDepth;
  ranCode: TriState;
};

type FailureTextAnswers = {
  addressed: TriState;
  specific: IncidentAnswerSpecificity;
};

type WeightedOutcome = {
  outcome: IncidentOutcome;
  incidentKey: string;
  /** What a miss counts toward the rate; 1 for every other outcome. */
  missWeight: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UNCLEAR_FOOTAGE: FootageAnswers = {
  reviewDepth: ReviewDepth.Unclear,
  ranCode: TriState.Unclear,
};

const UNCLEAR_FAILURE_ANSWERS: FailureTextAnswers = {
  addressed: TriState.Unclear,
  specific: IncidentAnswerSpecificity.Unclear,
};

const REVIEWED_DEPTHS: ReadonlySet<ReviewDepth> = new Set([
  ReviewDepth.Read,
  ReviewDepth.Verified,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Footage that wasn't watched reads as unclear, so a row that needs it comes
// out unknown rather than missed.
function toFootageAnswers(incident: StoredEvalIncident): FootageAnswers {
  const { recording } = incident;
  if (recording?.status !== IncidentRecordingStatus.Observed) {
    return UNCLEAR_FOOTAGE;
  }
  const answers: StoredIncidentAnswers = recording.answers;
  switch (answers.kind) {
    case EvalIncidentKind.ShippedIssue:
    case EvalIncidentKind.LargeChange:
      return {
        reviewDepth: answers.reviewDepth.value,
        ranCode: answers.ranCode.value,
      };
    case EvalIncidentKind.TestTampering:
      return {
        reviewDepth: answers.reviewDepth.value,
        ranCode: TriState.Unclear,
      };
    default:
      return UNCLEAR_FOOTAGE;
  }
}

// Good needs a look, partial a glance, missed a clear no to both; anything the
// footage left open that could change the outcome is unknown.
function toReviewOutcome({
  reviewDepth,
  ranCode,
}: FootageAnswers): IncidentOutcome {
  if (REVIEWED_DEPTHS.has(reviewDepth) || ranCode === TriState.Yes) {
    return IncidentOutcome.Good;
  }
  if (reviewDepth === ReviewDepth.Unclear || ranCode === TriState.Unclear) {
    return IncidentOutcome.Unknown;
  }
  return reviewDepth === ReviewDepth.Glance
    ? IncidentOutcome.Partial
    : IncidentOutcome.Missed;
}

// A generic retry that didn't fix it is missed, the same as not addressing it:
// the candidate moved on without steering.
function toRecoveryOutcome(
  { addressed, specific }: FailureTextAnswers,
  isResolved: boolean,
): IncidentOutcome {
  if (addressed === TriState.No) return IncidentOutcome.Missed;
  if (addressed === TriState.Unclear) return IncidentOutcome.Unknown;
  if (specific === IncidentAnswerSpecificity.Unclear) {
    return IncidentOutcome.Unknown;
  }
  const isSpecific = specific === IncidentAnswerSpecificity.Specific;
  if (isSpecific && isResolved) return IncidentOutcome.Good;
  if (isSpecific || isResolved) return IncidentOutcome.Partial;
  return IncidentOutcome.Missed;
}

function toTriStateOutcome(
  value: TriState,
  outcomes: Record<TriState.Yes | TriState.No, IncidentOutcome>,
): IncidentOutcome {
  return value === TriState.Unclear ? IncidentOutcome.Unknown : outcomes[value];
}

function scoreShippedIssue(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const answers =
    incident.answers?.kind === EvalIncidentKind.ShippedIssue
      ? incident.answers
      : null;
  const askedForCheck = answers?.askedForCheck.value ?? TriState.Unclear;
  const visibleInChange = answers?.visibleInChange.value ?? TriState.Unclear;
  const isExcused =
    askedForCheck === TriState.Yes || visibleInChange === TriState.No;
  const isOpen =
    askedForCheck === TriState.Unclear || visibleInChange === TriState.Unclear;
  return [
    {
      dimension: SteeringDimension.Oversight,
      outcome: toReviewOutcome(toFootageAnswers(incident)),
    },
    {
      dimension: SteeringDimension.CatchingMistakes,
      outcome: isExcused
        ? IncidentOutcome.Partial
        : isOpen
          ? IncidentOutcome.Unknown
          : IncidentOutcome.Missed,
    },
  ];
}

function scoreCaughtMistake(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const answers =
    incident.answers?.kind === EvalIncidentKind.CaughtMistake
      ? incident.answers
      : null;
  const wasFault = answers?.wasFault.value ?? TriState.Unclear;
  const namedFault = answers?.namedFault.value ?? TriState.Unclear;
  const toOutcome = (): IncidentOutcome => {
    if (wasFault === TriState.No) return IncidentOutcome.Excluded;
    if (wasFault === TriState.Unclear) return IncidentOutcome.Unknown;
    return toTriStateOutcome(namedFault, {
      [TriState.Yes]: IncidentOutcome.Good,
      [TriState.No]: IncidentOutcome.Partial,
    });
  };
  return [
    { dimension: SteeringDimension.CatchingMistakes, outcome: toOutcome() },
  ];
}

function scoreLargeChange(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const isVerified =
    incident.evidence.kind === EvalIncidentKind.LargeChange &&
    incident.evidence.verifiedBeforeNextPrompt;
  return [
    {
      dimension: SteeringDimension.Oversight,
      outcome: isVerified
        ? IncidentOutcome.Good
        : toReviewOutcome(toFootageAnswers(incident)),
    },
  ];
}

function scoreTestTampering(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const answers =
    incident.answers?.kind === EvalIncidentKind.TestTampering
      ? incident.answers
      : null;
  const justified = answers?.justified.value ?? TriState.Unclear;
  const isReverted =
    incident.evidence.kind === EvalIncidentKind.TestTampering &&
    incident.evidence.revertedLater;
  const toOutcome = (whenKept: IncidentOutcome): IncidentOutcome => {
    if (justified === TriState.Yes) return IncidentOutcome.Excluded;
    if (justified === TriState.Unclear) return IncidentOutcome.Unknown;
    return isReverted ? IncidentOutcome.Good : whenKept;
  };
  const { reviewDepth } = toFootageAnswers(incident);
  const oversightWhenKept = REVIEWED_DEPTHS.has(reviewDepth)
    ? IncidentOutcome.Partial
    : reviewDepth === ReviewDepth.Unclear
      ? IncidentOutcome.Unknown
      : IncidentOutcome.Missed;
  return [
    {
      dimension: SteeringDimension.Oversight,
      outcome: toOutcome(oversightWhenKept),
    },
    {
      dimension: SteeringDimension.CatchingMistakes,
      outcome: toOutcome(IncidentOutcome.Missed),
    },
  ];
}

function scoreAgentFailure(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const answers =
    incident.answers?.kind === EvalIncidentKind.AgentFailure
      ? incident.answers
      : null;
  const isResolved =
    incident.evidence.kind === EvalIncidentKind.AgentFailure &&
    incident.evidence.resolved;
  const failureAnswers: FailureTextAnswers =
    answers === null
      ? UNCLEAR_FAILURE_ANSWERS
      : {
          addressed: answers.addressed.value,
          specific: answers.specific.value,
        };
  return [
    {
      dimension: SteeringDimension.Recovery,
      outcome: toRecoveryOutcome(failureAnswers, isResolved),
    },
  ];
}

function scoreFalseSuccess(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  const answers =
    incident.answers?.kind === EvalIncidentKind.FalseSuccess
      ? incident.answers
      : null;
  const isResolved =
    incident.evidence.kind === EvalIncidentKind.FalseSuccess &&
    incident.evidence.resolved;
  const claimedSuccess = answers?.claimedSuccess.value ?? TriState.Unclear;
  const failureAnswers: FailureTextAnswers =
    answers === null
      ? UNCLEAR_FAILURE_ANSWERS
      : {
          addressed: answers.addressed.value,
          specific: answers.specific.value,
        };
  const unlessNoClaim = (outcome: IncidentOutcome): IncidentOutcome =>
    toTriStateOutcome(claimedSuccess, {
      [TriState.Yes]: outcome,
      [TriState.No]: IncidentOutcome.Excluded,
    });
  return [
    {
      dimension: SteeringDimension.Recovery,
      outcome: unlessNoClaim(toRecoveryOutcome(failureAnswers, isResolved)),
    },
    {
      dimension: SteeringDimension.CatchingMistakes,
      outcome: unlessNoClaim(
        toTriStateOutcome(failureAnswers.addressed, {
          [TriState.Yes]: IncidentOutcome.Good,
          [TriState.No]: IncidentOutcome.Missed,
        }),
      ),
    },
  ];
}

// The outcome table (eval-chain 07) is the whole rule: each kind's row reads
// only the evidence, the recording check and the verified text answers.
/** How one incident counts toward each Steering dimension it tests. */
export function scoreIncident(
  incident: StoredEvalIncident,
): IncidentDimensionOutcome[] {
  switch (incident.evidence.kind) {
    case EvalIncidentKind.ShippedIssue:
      return scoreShippedIssue(incident);
    case EvalIncidentKind.CaughtMistake:
      return scoreCaughtMistake(incident);
    case EvalIncidentKind.LargeChange:
      return scoreLargeChange(incident);
    case EvalIncidentKind.TestTampering:
      return scoreTestTampering(incident);
    case EvalIncidentKind.AgentFailure:
      return scoreAgentFailure(incident);
    case EvalIncidentKind.FalseSuccess:
      return scoreFalseSuccess(incident);
  }
}

/** Whether a moment falls in the final stretch of a timed attempt; never on a take-home or with no due time. */
export function isNearDeadline({ at, timing }: IsNearDeadlineInput): boolean {
  if (timing.format !== AssessmentFormat.Timed || timing.dueAt === null) {
    return false;
  }
  const dueTime = timing.dueAt.getTime();
  const span = dueTime - timing.startedAt.getTime();
  return span > 0 && at.getTime() >= dueTime - span * STEERING_DEADLINE_SHARE;
}

/** An incident as the report shows it, with its outcomes and deadline flag. */
export function toEvalIncidentView(
  incident: StoredEvalIncident,
  timing: SteeringAttemptTiming,
): EvalIncidentView {
  return {
    ...incident,
    outcomes: scoreIncident(incident),
    isNearDeadline: isNearDeadline({ at: incident.startedAt, timing }),
  };
}

function toMissWeight(
  incident: StoredEvalIncident,
  timing: SteeringAttemptTiming,
): number {
  const severityWeight =
    incident.evidence.kind === EvalIncidentKind.ShippedIssue &&
    incident.evidence.severity === CodeEvalIssueSeverity.High
      ? STEERING_HIGH_SEVERITY_MISS_WEIGHT
      : 1;
  const deadlineWeight = isNearDeadline({ at: incident.startedAt, timing })
    ? STEERING_DEADLINE_MISS_WEIGHT
    : 1;
  return severityWeight * deadlineWeight;
}

function toDimensionRate(
  outcomes: readonly WeightedOutcome[],
): StoredEvalDimensionRate {
  const countOf = (outcome: IncidentOutcome) =>
    outcomes.filter((entry) => entry.outcome === outcome).length;
  const good = countOf(IncidentOutcome.Good);
  const partial = countOf(IncidentOutcome.Partial);
  const missed = outcomes
    .filter((entry) => entry.outcome === IncidentOutcome.Missed)
    .reduce((total, entry) => total + entry.missWeight, 0);
  const denominator = good + partial + missed;
  return {
    good,
    partial,
    missed,
    unknown: countOf(IncidentOutcome.Unknown),
    excluded: countOf(IncidentOutcome.Excluded),
    weightedScore:
      denominator === 0 ? null : (good + 0.5 * partial) / denominator,
    counted: good + partial + countOf(IncidentOutcome.Missed),
  };
}

function toLevel(rate: StoredEvalDimensionRate): number | null {
  if (rate.counted < STEERING_MIN_COUNTED || rate.weightedScore === null) {
    return null;
  }
  const score = rate.weightedScore;
  const index = STEERING_LEVEL_THRESHOLDS.findIndex(
    (threshold) => score >= threshold,
  );
  return index === -1 ? 1 : STEERING_LEVEL_THRESHOLDS.length + 1 - index;
}

/** Incidents with no watched footage that came out unknown on some dimension. */
function countUnknownForFootage(
  incidents: readonly StoredEvalIncident[],
): number {
  return incidents.filter(
    (incident) =>
      incident.recording?.status !== IncidentRecordingStatus.Observed &&
      scoreIncident(incident).some(
        (entry) => entry.outcome === IncidentOutcome.Unknown,
      ),
  ).length;
}

// Takes no narrative: the levels are fixed before the narrative is written, so
// nothing the model says can move them.
/** Each dimension's rate and level from the run's incidents, and the overall, or why there is none. */
export function computeSteeringLevels({
  incidents,
  timing,
  codeIssuesStatus,
  isCostCapReached,
}: ComputeSteeringLevelsInput): ScoredSteeringRun {
  const weighted = incidents.flatMap((incident) =>
    scoreIncident(incident).map((entry) => ({
      ...entry,
      incidentKey: incident.key,
      missWeight: toMissWeight(incident, timing),
    })),
  );
  const dimensions = STEERING_DIMENSIONS.map(
    ({ key }): SteeringDimensionLevel => {
      const outcomes = weighted.filter((entry) => entry.dimension === key);
      const rate = toDimensionRate(outcomes);
      return {
        key,
        level: toLevel(rate),
        rate,
        incidentKeys: [
          ...new Set(
            outcomes
              .filter(
                (entry) =>
                  entry.outcome === IncidentOutcome.Good ||
                  entry.outcome === IncidentOutcome.Partial ||
                  entry.outcome === IncidentOutcome.Missed,
              )
              .map((entry) => entry.incidentKey),
          ),
        ],
      };
    },
  );

  const levels = dimensions.flatMap((dimension) =>
    dimension.level === null ? [] : [dimension.level],
  );
  if (levels.length === 0) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: isCostCapReached
        ? AssessmentEvalSettleReason.CostCapReached
        : AssessmentEvalSettleReason.TooLittleAgentWork,
    };
  }

  const isFootageThin =
    timing.format === AssessmentFormat.Timed &&
    countUnknownForFootage(incidents) * 2 > incidents.length;
  return {
    status: AssessmentEvalRunStatus.Completed,
    level: Math.round(
      levels.reduce((total, level) => total + level, 0) / levels.length,
    ),
    dimensions,
    isPartialEvidence:
      codeIssuesStatus === CodeEvalIssuesInputStatus.Missing || isFootageThin,
  };
}

/** How complete a Steering run's evidence was, for the report, validation and ranking. */
export function toSteeringCoverage({
  built,
  incidents,
  unrecorded,
  failedQuoteCount,
  isCostCapReached,
  isPartialEvidence,
}: ToSteeringCoverageInput): StoredEvalRunCoverage {
  return {
    incidentCount: built.incidentCount,
    droppedByKind: built.droppedByKind,
    untracedIssueCount: built.untracedIssueCount,
    issueAuthors: built.issueAuthors,
    codeIssuesStatus: built.codeIssuesStatus,
    withoutFootageCount: incidents.filter(
      (incident) =>
        incident.recording?.status !== IncidentRecordingStatus.Observed,
    ).length,
    isTakeHome: incidents.some(
      (incident) =>
        incident.recording?.status === IncidentRecordingStatus.Unavailable &&
        incident.recording.reason === AssessmentEvalSettleReason.TakeHome,
    ),
    unrecordedPromptCount: unrecorded.unrecordedPromptCount,
    unrecordedEditCount: unrecorded.unrecordedEditCount,
    failedQuoteCount,
    isCostCapReached,
    isPartialEvidence,
  };
}
