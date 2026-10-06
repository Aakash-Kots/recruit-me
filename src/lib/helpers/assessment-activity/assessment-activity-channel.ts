import { ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX } from "@/lib/constants/assessment-activity";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The pub/sub channel one assessment's activity signals travel on. */
export function toAssessmentActivityChannel(assessmentId: string): string {
  return `${ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX}${assessmentId}`;
}

/** The assessment an activity channel names, or null for any other channel. */
export function fromAssessmentActivityChannel(channel: string): string | null {
  if (!channel.startsWith(ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX)) {
    return null;
  }
  const assessmentId = channel.slice(
    ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX.length,
  );

  return assessmentId.length > 0 ? assessmentId : null;
}
