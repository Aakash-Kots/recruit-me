import { ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE } from "@/lib/constants/assessment-activity";
import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The assessment has no live activity to stream: it is not in progress. */
export class AssessmentActivityStreamUnavailableError extends AppError {
  constructor(
    message = "Live activity is only available while the assessment is in progress",
  ) {
    super(ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE, message);
  }
}
