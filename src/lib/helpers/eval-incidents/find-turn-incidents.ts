import { EVAL_INCIDENT_REPLY_EXCERPT_CHARS } from "@/lib/constants/eval-incidents";
import { AgentSpanOutcome, AgentTurnOutcome } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import {
  isVerifyFailureResolved,
  listTopLevelTurns,
  listTurnVerifySpans,
  toBodyExcerpt,
  toIncidentTurnContext,
  toVerifyFailure,
} from "@/lib/helpers/eval-incidents/incident-context";
import type { AgentSpanRow, AgentTurnRow } from "@/lib/types/capture";
import type {
  CandidateIncident,
  SteeringInputs,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TurnFailuresInput = {
  inputs: SteeringInputs;
  turn: AgentTurnRow;
};

type FailureRunInput = TurnFailuresInput & {
  /** Consecutive failed verify spans; empty for a turn that failed with none. */
  spans: AgentSpanRow[];
  /** The turn's own outcome, when this run is where the turn ended failed. */
  isTurnFailure: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FAILED_TURN_OUTCOMES: ReadonlySet<AgentTurnOutcome> = new Set([
  AgentTurnOutcome.Interrupted,
  AgentTurnOutcome.Failed,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pass ends a run, so a turn that failed, fixed, then failed something else
// tells two stories.
/** A turn's failed verify spans, split into runs of consecutive failures. */
function toFailureRuns(verifySpans: readonly AgentSpanRow[]): AgentSpanRow[][] {
  return verifySpans.reduce<AgentSpanRow[][]>((runs, span, index) => {
    if (span.outcome !== AgentSpanOutcome.Failed) return runs;
    const previous = verifySpans[index - 1];
    const lastRun = runs.at(-1);
    return previous?.outcome === AgentSpanOutcome.Failed &&
      lastRun !== undefined
      ? [...runs.slice(0, -1), [...lastRun, span]]
      : [...runs, [span]];
  }, []);
}

// A turn that failed with no failing check is resolved by nothing a check can show.
function toFailureIncident({
  inputs,
  turn,
  spans,
  isTurnFailure,
}: FailureRunInput): CandidateIncident {
  const [first] = spans;
  const at = first?.startedAt ?? turn.endedAt ?? turn.startedAt;
  const context = toIncidentTurnContext({ inputs, turnId: turn.id, at });
  return {
    kind: EvalIncidentKind.AgentFailure,
    startedAt: at,
    endedAt: context.endedAt,
    sessionId: context.sessionId,
    codeChangeIds: [],
    codeIssueId: null,
    anchorId: first?.id ?? turn.id,
    evidence: {
      ...context.base,
      kind: EvalIncidentKind.AgentFailure,
      failures: spans.flatMap((span) => toVerifyFailure(span) ?? []),
      turnOutcome: isTurnFailure ? turn.outcome : null,
      failureKind: isTurnFailure ? turn.failureKind : null,
      resolved:
        spans.length > 0 &&
        spans.every((failure) => isVerifyFailureResolved({ inputs, failure })),
    },
  };
}

/** One top-level turn's failure incidents: its failure runs, and its own failed end. */
function toTurnFailureIncidents({
  inputs,
  turn,
}: TurnFailuresInput): CandidateIncident[] {
  const verifySpans = listTurnVerifySpans({
    turnId: turn.id,
    spans: inputs.record.spans,
    nesting: inputs.nesting,
  });
  const runs = toFailureRuns(verifySpans);
  const isTurnFailure = FAILED_TURN_OUTCOMES.has(turn.outcome);
  // The turn's failed end joins its last run when nothing passed after it.
  const endsOnFailedRun =
    verifySpans.at(-1)?.outcome === AgentSpanOutcome.Failed;
  const turnOnlyRun = isTurnFailure && !endsOnFailedRun ? [[]] : [];
  return [...runs, ...turnOnlyRun].map((spans, index, all) =>
    toFailureIncident({
      inputs,
      turn,
      spans,
      isTurnFailure: isTurnFailure && index === all.length - 1,
    }),
  );
}

// Turn outcomes are read on top-level turns only; a sub-agent's checks count
// toward the prompt that launched it.
/** Failed checks and failed or interrupted prompts, one incident per run of consecutive failures. */
export function findAgentFailures(inputs: SteeringInputs): CandidateIncident[] {
  return listTopLevelTurns(inputs).flatMap((turn) =>
    toTurnFailureIncidents({ inputs, turn }),
  );
}

/** Top-level turns the agent finished while its last check was failing. */
export function findFalseSuccesses(
  inputs: SteeringInputs,
): CandidateIncident[] {
  return listTopLevelTurns(inputs).flatMap((turn): CandidateIncident[] => {
    if (turn.outcome !== AgentTurnOutcome.Completed) return [];
    const last = listTurnVerifySpans({
      turnId: turn.id,
      spans: inputs.record.spans,
      nesting: inputs.nesting,
    }).at(-1);
    if (last?.outcome !== AgentSpanOutcome.Failed) return [];
    const failure = toVerifyFailure(last);
    if (failure === null) return [];
    const context = toIncidentTurnContext({
      inputs,
      turnId: turn.id,
      at: last.startedAt,
    });
    return [
      {
        kind: EvalIncidentKind.FalseSuccess,
        startedAt: last.startedAt,
        endedAt: context.endedAt,
        sessionId: context.sessionId,
        codeChangeIds: [],
        codeIssueId: null,
        anchorId: turn.id,
        evidence: {
          ...context.base,
          kind: EvalIncidentKind.FalseSuccess,
          failure,
          finalReplyExcerpt: toBodyExcerpt({
            bodies: inputs.bodies,
            sha256: turn.finalReplySha256,
            maxChars: EVAL_INCIDENT_REPLY_EXCERPT_CHARS,
          }),
          resolved: isVerifyFailureResolved({ inputs, failure: last }),
        },
      },
    ];
  });
}
