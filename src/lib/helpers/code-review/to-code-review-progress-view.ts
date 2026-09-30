import { EVAL_RUN_PROGRESS_ACTIVITY_MAX } from "@/lib/constants/code-review";
import {
  AssessmentEvalRunStatus,
  EvalRunEventKind,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewActivityKind,
  CodeReviewProgressPhase,
  CodeReviewSlotOutcome,
  CodeReviewToolCallStatus,
  CodeReviewToolKind,
  CodeReviewTurnKind,
} from "@/lib/enums/code-review";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AnswerCheckedEvalRunEventPayload,
  CodeReviewActivityLine,
  CodeReviewProgressView,
  EvalRunEventPayload,
  ToolCallEvalRunEventPayload,
} from "@/lib/schemas";
import type {
  EvalRunProgressSnapshot,
  StoredEvalRunEvent,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ActivityDescription = Pick<CodeReviewActivityLine, "kind" | "label">;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Server and reviewer clocks differ, so events can land slightly out of order;
// the phase only ever moves forward along this list.
const PHASE_ORDER: readonly CodeReviewProgressPhase[] = [
  CodeReviewProgressPhase.Queued,
  CodeReviewProgressPhase.WaitingForCapacity,
  CodeReviewProgressPhase.Starting,
  CodeReviewProgressPhase.Reviewing,
  CodeReviewProgressPhase.Finishing,
];

const TURN_ACTIVITY: Record<CodeReviewTurnKind, ActivityDescription> = {
  [CodeReviewTurnKind.Answer]: {
    kind: CodeReviewActivityKind.Setup,
    label: "Reviewer started reading the submission",
  },
  [CodeReviewTurnKind.AnswerNow]: {
    kind: CodeReviewActivityKind.Warning,
    label: "Asked the reviewer to answer from what it has read",
  },
  [CodeReviewTurnKind.Retry]: {
    kind: CodeReviewActivityKind.Warning,
    label: "Asked the reviewer to fix its answer",
  },
};

const FINISHED_LABELS: Record<CodeReviewSlotOutcome, string> = {
  [CodeReviewSlotOutcome.Completed]:
    "Reviewer finished; verifying and storing the result",
  [CodeReviewSlotOutcome.NotReviewable]:
    "Nothing in the submission could be reviewed",
  [CodeReviewSlotOutcome.TimedOut]: "Reviewer ran out of time",
  [CodeReviewSlotOutcome.BudgetExhausted]: "Reviewer spent its model budget",
  [CodeReviewSlotOutcome.AgentFailed]: "Reviewer stopped with an error",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The phase an event proves the run has reached. */
function toEventPhase(payload: EvalRunEventPayload): CodeReviewProgressPhase {
  switch (payload.kind) {
    case EvalRunEventKind.Claimed:
      return CodeReviewProgressPhase.Queued;
    case EvalRunEventKind.CapacityWaiting:
      return CodeReviewProgressPhase.WaitingForCapacity;
    case EvalRunEventKind.SandboxStarted:
      return CodeReviewProgressPhase.Starting;
    case EvalRunEventKind.AnswerAccepted:
    case EvalRunEventKind.Finished:
      return CodeReviewProgressPhase.Finishing;
    case EvalRunEventKind.AnswerChecked:
      return payload.isAccepted
        ? CodeReviewProgressPhase.Finishing
        : CodeReviewProgressPhase.Reviewing;
    default:
      return CodeReviewProgressPhase.Reviewing;
  }
}

/** The plain-text activity line an event reads as, or null for events too noisy to list. */
function describeEvent(
  payload: EvalRunEventPayload,
): ActivityDescription | null {
  switch (payload.kind) {
    case EvalRunEventKind.Claimed:
      return { kind: CodeReviewActivityKind.Setup, label: "Queued for review" };
    case EvalRunEventKind.CapacityWaiting:
      return {
        kind: CodeReviewActivityKind.Setup,
        label: `Waiting for a review VM (round ${payload.round} of ${payload.maxRounds})`,
      };
    case EvalRunEventKind.SandboxStarted:
      return { kind: CodeReviewActivityKind.Setup, label: "Review VM started" };
    case EvalRunEventKind.ScopeListed:
      return {
        kind: CodeReviewActivityKind.Setup,
        label: `Found ${pluralize(payload.scopeCount, "reviewable file")}`,
      };
    case EvalRunEventKind.TurnStarted:
      return TURN_ACTIVITY[payload.turn];
    case EvalRunEventKind.ModelStep:
      return null;
    case EvalRunEventKind.ToolCall:
      return describeToolCall(payload);
    case EvalRunEventKind.ModelRetry:
      return {
        kind: CodeReviewActivityKind.Warning,
        label: `Model provider busy; retrying (attempt ${payload.attempt})`,
      };
    case EvalRunEventKind.StepCapReached:
      return {
        kind: CodeReviewActivityKind.Warning,
        label: `Reached the ${payload.maxSteps}-step limit`,
      };
    case EvalRunEventKind.AnswerChecked:
      return { kind: CodeReviewActivityKind.Check, label: describeAnswerCheck(payload) };
    case EvalRunEventKind.AnswerAccepted:
      return {
        kind: CodeReviewActivityKind.Result,
        label: `Preliminary level ${payload.level} of 5`,
      };
    case EvalRunEventKind.Finished:
      return {
        kind: CodeReviewActivityKind.Result,
        label: FINISHED_LABELS[payload.outcome],
      };
  }
}

// A failed check with no rejected citation means the answer was malformed or
// left a dimension uncited, not that a citation was wrong.
/** An answer check's activity line. */
function describeAnswerCheck(payload: AnswerCheckedEvalRunEventPayload): string {
  if (payload.isAccepted) return "Answer passed the citation check";
  return payload.rejectedCount === 0
    ? "Answer was incomplete; asked the reviewer to fix it"
    : `Answer failed the citation check (${pluralize(payload.rejectedCount, "citation")} rejected)`;
}

/** A tool call's activity line; searches never say what they searched for. */
function describeToolCall(
  payload: ToolCallEvalRunEventPayload,
): ActivityDescription {
  const hasFailed = payload.status === CodeReviewToolCallStatus.Failed;
  switch (payload.tool) {
    case CodeReviewToolKind.Read:
      return {
        kind: CodeReviewActivityKind.Read,
        label:
          payload.target === null
            ? "Tried to read outside the repository"
            : `${hasFailed ? "Could not read" : "Read"} ${payload.target}`,
      };
    case CodeReviewToolKind.Search:
      return {
        kind: CodeReviewActivityKind.Search,
        label: hasFailed
          ? "A repository search failed"
          : "Searched the repository",
      };
    case CodeReviewToolKind.Other:
      return {
        kind: CodeReviewActivityKind.Tool,
        label: hasFailed ? "A tool call failed" : "Used a tool",
      };
  }
}

/** The later of two phases along the run's lifecycle. */
function toLaterPhase(
  current: CodeReviewProgressPhase,
  next: CodeReviewProgressPhase,
): CodeReviewProgressPhase {
  return PHASE_ORDER.indexOf(next) > PHASE_ORDER.indexOf(current)
    ? next
    : current;
}

/** The repo file a completed read opened, or null for any other event. */
function toOpenedFile({ payload }: StoredEvalRunEvent): string | null {
  return payload.kind === EvalRunEventKind.ToolCall &&
    payload.tool === CodeReviewToolKind.Read &&
    payload.status === CodeReviewToolCallStatus.Completed
    ? payload.target
    : null;
}

/** One stored event as an activity line, or null when it is not listed. */
function toActivityLine(
  event: StoredEvalRunEvent,
): CodeReviewActivityLine | null {
  const description = describeEvent(event.payload);
  return description === null
    ? null
    : { id: event.id, at: event.occurredAt.toISOString(), ...description };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The whole client-visible surface of a live review: every string is written
// here from enum-typed fields, so no event payload reaches the browser as is.
/** Fold a run's row and its current attempt's events into the view its progress stream sends. */
export function toCodeReviewProgressView(
  snapshot: EvalRunProgressSnapshot,
): CodeReviewProgressView {
  const initial: CodeReviewProgressView = {
    phase: CodeReviewProgressPhase.Queued,
    step: 0,
    maxSteps: null,
    currentFile: null,
    filesOpened: 0,
    capacityRound: null,
    maxRounds: null,
    startedAt: snapshot.startedAt?.toISOString() ?? null,
    costNanoUsd: snapshot.costNanoUsd,
    preview: null,
    activity: [],
  };
  if (snapshot.status === AssessmentEvalRunStatus.Pending) return initial;

  const view = snapshot.events.reduce<CodeReviewProgressView>(
    (current, { payload }) => {
      const next: CodeReviewProgressView = {
        ...current,
        phase: toLaterPhase(current.phase, toEventPhase(payload)),
      };
      switch (payload.kind) {
        case EvalRunEventKind.CapacityWaiting:
          return {
            ...next,
            capacityRound: payload.round,
            maxRounds: payload.maxRounds,
          };
        case EvalRunEventKind.TurnStarted:
          return { ...next, step: 0 };
        case EvalRunEventKind.ModelStep:
          return { ...next, step: payload.step, maxSteps: payload.maxSteps };
        case EvalRunEventKind.ToolCall:
          return payload.tool === CodeReviewToolKind.Read &&
            payload.target !== null
            ? { ...next, currentFile: payload.target }
            : next;
        case EvalRunEventKind.AnswerAccepted:
          return {
            ...next,
            preview: {
              level: payload.level,
              summary: payload.summary,
              dimensions: payload.dimensions,
            },
          };
        default:
          return next;
      }
    },
    initial,
  );

  const openedFiles = new Set(
    snapshot.events
      .map(toOpenedFile)
      .filter((path): path is string => path !== null),
  );
  const activity = snapshot.events
    .map(toActivityLine)
    .filter((line): line is CodeReviewActivityLine => line !== null)
    .slice(-EVAL_RUN_PROGRESS_ACTIVITY_MAX);
  return { ...view, filesOpened: openedFiles.size, activity };
}
