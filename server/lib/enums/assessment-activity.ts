// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// The client treats these differently: unauthorized means mint again and
// reconnect, forbidden means the attempt is over, so stop and poll.
/** Why an activity stream open was refused. */
export enum AssessmentActivityStreamAuthFailure {
  Unauthorized = "unauthorized",
  Forbidden = "forbidden",
}
