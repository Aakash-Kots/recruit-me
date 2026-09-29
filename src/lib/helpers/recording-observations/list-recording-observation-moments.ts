import {
  DECISION_POINT_SOURCE_LABELS,
  OBSERVED_ACTIVITY_LABELS,
} from "@/lib/constants/recording-observations";
import type {
  RecordingObservationMoment,
  StoredObservedDecision,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What a decision was about: its path, its tool, or just its source. */
function describeDecision(decision: StoredObservedDecision): string {
  const subject = decision.paths[0] ?? decision.toolName;
  const source = DECISION_POINT_SOURCE_LABELS[decision.source];
  return subject === null || subject === undefined ? source : `${source}: ${subject}`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The single source of what an `O:` key names, so display resolution and the
// judge's shown keys can never disagree about which keys exist.
/** Every citable moment in stored window observations, in window order then item order. */
export function listRecordingObservationMoments(
  observations: readonly StoredWindowObservation[],
): RecordingObservationMoment[] {
  return observations.flatMap((observation) => [
    ...observation.steps.map((step) => ({
      key: step.key,
      at: new Date(step.startedAt),
      label: `${OBSERVED_ACTIVITY_LABELS[step.activity]}: ${step.description}`,
    })),
    ...observation.decisions.map((decision) => ({
      key: decision.key,
      at: new Date(decision.askedAt),
      label: describeDecision(decision),
    })),
    ...observation.unhookedAgentMoments.map((moment) => ({
      key: moment.key,
      at: new Date(moment.at),
      label: `Agent (${moment.tool}), seen on screen: ${moment.description}`,
    })),
    ...observation.saidAloud.map((note) => ({
      key: note.key,
      at: new Date(note.at),
      label: `Said aloud: ${note.note}`,
    })),
    ...observation.notable.map((note) => ({
      key: note.key,
      at: new Date(note.at),
      label: note.note,
    })),
  ]);
}
