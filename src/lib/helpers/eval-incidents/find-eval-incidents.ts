import {
  EVAL_INCIDENT_MAX,
  EVAL_INCIDENT_PRIORITY,
} from "@/lib/constants/eval-incidents";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import {
  findCaughtMistakes,
  findLargeChanges,
  findTestTampering,
} from "@/lib/helpers/eval-incidents/find-change-incidents";
import { toIncidentKey } from "@/lib/helpers/eval-incidents/eval-incident-evidence-key";
import { findShippedIssues } from "@/lib/helpers/eval-incidents/find-issue-incidents";
import {
  findAgentFailures,
  findFalseSuccesses,
} from "@/lib/helpers/eval-incidents/find-turn-incidents";
import type {
  CandidateIncident,
  SelectedIncidents,
  SteeringInputs,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A false success already tells its turn's failing checks, so the same turn's
// failures don't also make an agent failure.
/** Every incident the record holds, before the cap. */
export function findEvalIncidents(inputs: SteeringInputs): CandidateIncident[] {
  const falseSuccesses = findFalseSuccesses(inputs);
  const falseSuccessTurnKeys = new Set(
    falseSuccesses.map((incident) => incident.evidence.turnKey),
  );
  const agentFailures = findAgentFailures(inputs).filter(
    (incident) => !falseSuccessTurnKeys.has(incident.evidence.turnKey),
  );
  return [
    ...findShippedIssues(inputs),
    ...findCaughtMistakes(inputs),
    ...agentFailures,
    ...falseSuccesses,
    ...findTestTampering(inputs),
    ...findLargeChanges(inputs),
  ];
}

function toPriorityTier(kind: EvalIncidentKind): number {
  const tier = EVAL_INCIDENT_PRIORITY.findIndex((kinds) => kinds.has(kind));
  return tier === -1 ? EVAL_INCIDENT_PRIORITY.length : tier;
}

function toLargeChangeLines(incident: CandidateIncident): number {
  return incident.evidence.kind === EvalIncidentKind.LargeChange
    ? incident.evidence.linesAdded
    : 0;
}

// Ties break on the anchor row's id, then the kind (one change can be both a
// catch and a tamper), so a retry on the same record keys the same incidents.
function compareByTime(
  left: CandidateIncident,
  right: CandidateIncident,
): number {
  return (
    left.startedAt.getTime() - right.startedAt.getTime() ||
    left.anchorId.localeCompare(right.anchorId) ||
    left.kind.localeCompare(right.kind)
  );
}

function compareByPriority(
  left: CandidateIncident,
  right: CandidateIncident,
): number {
  return (
    toPriorityTier(left.kind) - toPriorityTier(right.kind) ||
    toLargeChangeLines(right) - toLargeChangeLines(left) ||
    compareByTime(left, right)
  );
}

/** Keep the highest-priority incidents under the cap, keyed `X1…Xn` in time order, and count the rest per kind. */
export function selectIncidents(
  candidates: readonly CandidateIncident[],
): SelectedIncidents {
  const ranked = candidates.toSorted(compareByPriority);
  const kept = ranked.slice(0, EVAL_INCIDENT_MAX);
  const dropped = ranked.slice(EVAL_INCIDENT_MAX);
  return {
    incidents: kept.toSorted(compareByTime).map((incident, index) => ({
      ...incident,
      key: toIncidentKey(index + 1),
    })),
    droppedByKind: Object.fromEntries(
      Object.values(EvalIncidentKind).map((kind) => [
        kind,
        dropped.filter((incident) => incident.kind === kind).length,
      ]),
    ) as Record<EvalIncidentKind, number>,
  };
}
