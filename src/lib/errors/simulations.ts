import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// Drafts save half-written, so this is checked at issue; publishing refuses on
// the same gaps through the role assessment's publish blocker.
/** A simulation's scenario is missing something a candidate needs. */
export class SimulationScenarioIncompleteError extends AppError {
  constructor(message = "Finish the scenario before it goes to candidates") {
    super("SIMULATION_SCENARIO_INCOMPLETE", message);
  }
}

// One call per exercise: a redial would let a candidate retry a call that went
// badly, which the single-take design rules out.
/** The call for this exercise has already ended, so it cannot be dialled again. */
export class SimulationCallEndedError extends AppError {
  constructor(message = "This call has already ended") {
    super("SIMULATION_CALL_ENDED", message);
  }
}

/** The assessment is not in progress, so no call can be started on it. */
export class SimulationCallNotLiveError extends AppError {
  constructor(message = "This assessment is not in progress") {
    super("SIMULATION_CALL_NOT_LIVE", message);
  }
}

/** A call socket token is missing, forged, expired, or names something it may not. */
export class SimulationCallTokenInvalidError extends AppError {
  constructor(message = "This call link is no longer valid") {
    super("SIMULATION_CALL_TOKEN_INVALID", message);
  }
}

/** The voice model is not configured or could not be reached. */
export class SimulationProviderUnavailableError extends AppError {
  constructor(message = "We couldn't connect the call") {
    super("SIMULATION_PROVIDER_UNAVAILABLE", message);
  }
}

/** The organization has used its Test calls for the day. */
export class SimulationPreviewCapReachedError extends AppError {
  constructor(message: string) {
    super("SIMULATION_PREVIEW_CAP_REACHED", message);
  }
}

/** The exercise named is not in this simulation's snapshot. */
export class SimulationExerciseNotFoundError extends AppError {
  constructor(message = "This call isn't part of the assessment") {
    super("SIMULATION_EXERCISE_NOT_FOUND", message);
  }
}
