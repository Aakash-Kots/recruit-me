import type { AssessmentActivityStreamTokenClaims } from "@/lib/schemas";
import type { AssessmentActivityStreamAuthFailure } from "../enums/assessment-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A stream token and the assessment the request's path names. */
export type AuthenticateActivityStreamInput = {
  token: string;
  assessmentId: string;
};

/** The verified claims of an activity stream open, or why it was refused. */
export type ActivityStreamAuthResult =
  | { ok: true; claims: AssessmentActivityStreamTokenClaims }
  | { ok: false; failure: AssessmentActivityStreamAuthFailure };

/** The assessment a stream follows, and the request signal that ends it. */
export type StreamAssessmentActivityInput = {
  assessmentId: string;
  signal: AbortSignal;
};
