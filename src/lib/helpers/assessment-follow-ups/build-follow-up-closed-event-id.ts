// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One id per assessment, so however many paths close a follow-up, Inngest
// dedupes them into a single teardown.
/** The Inngest event id a follow-up's close is sent under. */
export function buildFollowUpClosedEventId(assessmentId: string): string {
  return `assessment-follow-up-closed-${assessmentId}`;
}
