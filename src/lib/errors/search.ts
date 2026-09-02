import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The recruiter has run more searches than the window allows. */
export class SearchRateLimitError extends AppError {
  constructor(
    message = "You've run a lot of searches in a short time — try again shortly.",
  ) {
    super("SEARCH_RATE_LIMITED", message);
  }
}
