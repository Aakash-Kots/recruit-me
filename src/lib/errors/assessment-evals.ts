import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// A stale event must never judge a different tree than the one submitted.
/** The requested head SHA is no longer the assessment's submitted head. */
export class EvalHeadShaMismatchError extends AppError {
  constructor(message = "That commit is not the submitted head") {
    super("EVAL_HEAD_SHA_MISMATCH", message);
  }
}

/** No eval run with that id exists. */
export class EvalRunNotFoundError extends AppError {
  constructor(message = "Eval run not found") {
    super("EVAL_RUN_NOT_FOUND", message);
  }
}

/** The run is in flight, or settled for a reason a re-run would only repeat. */
export class EvalRunNotRerunnableError extends AppError {
  constructor(message = "This eval run cannot be re-run") {
    super("EVAL_RUN_NOT_RERUNNABLE", message);
  }
}

// Every session's digest failed or cited nothing it was shown, so the judge would
// read no citable evidence; a re-run is the recovery, not a retry of this one.
/** No agent session of the assessment could be digested. */
export class EvalNoSessionDigestsError extends AppError {
  constructor(message = "No agent session could be digested") {
    super("EVAL_NO_SESSION_DIGESTS", message);
  }
}
