import { eq } from "drizzle-orm";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { HarnessNotAuthenticatedError } from "@/lib/errors/harness";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import {
  decodeUnverifiedHmacPayload,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { isTelemetryIngestOpen } from "@/lib/helpers/workbench/is-telemetry-ingest-open";
import { harnessPushTokenPayloadSchema } from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentRepository } from "@/server/db/schema";
import { deriveAssessmentPushSecret } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateHarnessInput = {
  pushToken: string;
  /** When the batch arrived, so a token outside the ingest window is rejected. */
  receivedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every rejection is the same error so a caller cannot tell a forged signature
// from a closed window; the token names its own assessment, which the derived
// secret then binds it to.
/** Resolve the push or repo token a harness presents to the assessment it may push telemetry for. */
export async function authenticateHarness({
  pushToken,
  receivedAt,
  database = db,
}: AuthenticateHarnessInput): Promise<AuthenticatedHarness> {
  // The assessment id is read unverified only to pick the verifying secret; a
  // forged payload fails the signed verify that follows.
  const claims = decodeUnverifiedHmacPayload({
    token: pushToken,
    schema: harnessPushTokenPayloadSchema,
  });
  if (!claims) throw new HarnessNotAuthenticatedError();

  const verified = await verifyHmacToken({
    token: pushToken,
    accessSecret: deriveAssessmentPushSecret(claims.assessmentId),
    schema: harnessPushTokenPayloadSchema,
  });
  if (!verified) throw new HarnessNotAuthenticatedError();

  const [joined] = await database
    .select({
      row: assessment,
      captureSettingsSha: assessmentRepository.captureSettingsSha,
    })
    .from(assessment)
    .leftJoin(
      assessmentRepository,
      eq(assessmentRepository.assessmentId, assessment.id),
    )
    .where(eq(assessment.id, verified.assessmentId))
    .limit(1);
  if (
    !joined ||
    toAssessmentEnvironment(joined.row.environment) !==
      AssessmentEnvironment.OwnHarness
  ) {
    throw new HarnessNotAuthenticatedError();
  }
  const { row, captureSettingsSha } = joined;

  const isOpen = isTelemetryIngestOpen({
    status: toAssessmentStatus(row.status),
    submittedAt: row.submittedAt,
    closedAt: row.closedAt,
    receivedAt,
  });
  if (!isOpen) throw new HarnessNotAuthenticatedError();

  return {
    assessmentId: row.id,
    purpose: verified.purpose,
    isCaptureCommitted: captureSettingsSha !== null,
    disclosureVersion: resolveDisclosureVersion(row.disclosureVersion),
    acceptedAt: row.acceptedAt,
    isScreenRecorded: row.screenRecordingRequired,
    status: toAssessmentStatus(row.status),
  };
}
