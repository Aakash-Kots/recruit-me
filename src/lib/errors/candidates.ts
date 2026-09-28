import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// The same answer whether the person does not exist or this workspace holds no
// role candidate on them, so a profile id cannot be probed from another workspace.
/** This workspace is not tracking a candidate with that id. */
export class CandidateNotFoundError extends AppError {
  constructor(message = "Candidate not found") {
    super("CANDIDATE_NOT_FOUND", message);
  }
}
