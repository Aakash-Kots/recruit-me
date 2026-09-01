import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The 1:1 candidate profile could not be created or located for a user. */
export class CandidateProfileProvisioningError extends AppError {
  constructor(message = "Could not provision candidate profile") {
    super("CANDIDATE_PROFILE_PROVISIONING_FAILED", message);
  }
}
