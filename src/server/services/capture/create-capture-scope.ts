import { ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION } from "@/lib/constants/assessment-follow-ups";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import type { CaptureScopeSubject } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope } from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureScopeAttempt = Pick<
  Assessment,
  | "organizationId"
  | "candidateProfileId"
  | "roleAssessmentId"
  | "disclosureVersion"
  | "recordingConsentVersion"
  | "followUpDisclosureVersion"
>;

type CreateCaptureScopeInput = {
  subject: CaptureScopeSubject;
  /** The attempt the subject belongs to, as accepted. */
  attempt: CaptureScopeAttempt;
  startedAt: Date;
  /** Set only when opening a scope for work that already ended. */
  endedAt?: Date | null;
  database?: DbOrTransaction;
};

type ToScopeVersionsInput = Pick<
  CreateCaptureScopeInput,
  "subject" | "attempt"
>;

type ScopeVersions = {
  disclosureVersion: number;
  recordingConsentVersion: number | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A follow-up's one disclosure covers both what is captured and its recording,
// so it fills both; a row accepted before the column existed took the current one.
function toScopeVersions({
  subject,
  attempt,
}: ToScopeVersionsInput): ScopeVersions {
  if (subject.kind === CaptureScopeKind.FollowUp) {
    const followUpVersion =
      attempt.followUpDisclosureVersion ??
      ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION;
    return {
      disclosureVersion: followUpVersion,
      recordingConsentVersion: followUpVersion,
    };
  }
  return {
    disclosureVersion: resolveDisclosureVersion(attempt.disclosureVersion),
    recordingConsentVersion: attempt.recordingConsentVersion,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent on the subject, so a retried accept or a backfill rerun leaves the
// first scope, and its disclosure, untouched.
/** Open the capture scope for an accepted attempt or a started follow-up. */
export async function createCaptureScope({
  subject,
  attempt,
  startedAt,
  endedAt = null,
  database = db,
}: CreateCaptureScopeInput): Promise<void> {
  const isAssessment = subject.kind === CaptureScopeKind.Assessment;
  await database
    .insert(captureScope)
    .values({
      kind: subject.kind,
      assessmentId: isAssessment ? subject.assessmentId : null,
      followUpId: isAssessment ? null : subject.followUpId,
      organizationId: attempt.organizationId,
      candidateProfileId: attempt.candidateProfileId,
      roleAssessmentId: attempt.roleAssessmentId,
      ...toScopeVersions({ subject, attempt }),
      startedAt,
      endedAt,
    })
    .onConflictDoNothing({
      target: isAssessment
        ? captureScope.assessmentId
        : captureScope.followUpId,
    });
}
