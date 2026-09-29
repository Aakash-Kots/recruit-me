import { AppRoute } from "@/lib/enums/routes";
import type { BuildCandidateAssessmentRouteInput } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of one assessment's candidate page, where its follow-up card lives. */
export function buildCandidateAssessmentRoute({
  assessmentId,
}: BuildCandidateAssessmentRouteInput): string {
  return `${AppRoute.Assessments}/${encodeURIComponent(assessmentId)}`;
}

/** The path of one assessment's recorded follow-up surface. */
export function buildFollowUpRoute({
  assessmentId,
}: BuildCandidateAssessmentRouteInput): string {
  return `${buildCandidateAssessmentRoute({ assessmentId })}/follow-up`;
}

/** The Server-Sent Events endpoint one assessment's repository setup streams its progress from. */
export function buildAssessmentProvisioningStreamRoute({
  assessmentId,
}: BuildCandidateAssessmentRouteInput): string {
  return `${AppRoute.AssessmentsApi}/${encodeURIComponent(assessmentId)}/provisioning`;
}
