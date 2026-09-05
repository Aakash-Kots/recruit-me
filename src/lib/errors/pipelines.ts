import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No pipeline with that id exists in this workspace. */
export class PipelineNotFoundError extends AppError {
  constructor(message = "Pipeline not found") {
    super("PIPELINE_NOT_FOUND", message);
  }
}

/** The pipeline is closed, so nobody new may be added to it. */
export class PipelineClosedError extends AppError {
  constructor(message = "This pipeline is closed") {
    super("PIPELINE_CLOSED", message);
  }
}

/** The stage referenced is not in this pipeline, or has been deleted. */
export class PipelineStageNotFoundError extends AppError {
  constructor(message = "That stage no longer exists") {
    super("PIPELINE_STAGE_NOT_FOUND", message);
  }
}

/** A stage cannot be deleted while leads are still standing in it. */
export class PipelineStageHasLeadsError extends AppError {
  constructor(message = "Move the leads out of that stage before deleting it") {
    super("PIPELINE_STAGE_HAS_LEADS", message);
  }
}

/** The edit would leave the pipeline with nowhere to put anybody. */
export class PipelineStageRequiredError extends AppError {
  constructor(message = "A pipeline needs at least one stage") {
    super("PIPELINE_STAGE_REQUIRED", message);
  }
}

/** The pipeline or its stages could not be written. */
export class PipelineWriteError extends AppError {
  constructor(message = "Could not save the pipeline") {
    super("PIPELINE_WRITE_FAILED", message);
  }
}
