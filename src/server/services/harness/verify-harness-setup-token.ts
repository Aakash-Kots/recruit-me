import { eq } from "drizzle-orm";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  HarnessCaptureCommittedError,
  HarnessNotAuthenticatedError,
} from "@/lib/errors/harness";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import {
  decodeUnverifiedHmacPayload,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { harnessSetupTokenPayloadSchema } from "@/lib/schemas";
import type { VerifiedHarnessSetup } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentRepository } from "@/server/db/schema";
import { deriveAssessmentPushSecret } from "@/server/services/harness/derive-assessment-secrets";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VerifyHarnessSetupTokenInput = {
  setupToken: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every rejection is the same error so a caller cannot tell a forged signature
// from a wrong assessment; unlike the push token this has no ingest-window gate,
// since a candidate exchanges it before the first hook has fired. A repository
// with committed capture refuses, so a stale one-liner cannot add a second channel.
/** Resolve the setup token the install one-liner presents to the assessment it may connect. */
export async function verifyHarnessSetupToken({
  setupToken,
  database = db,
}: VerifyHarnessSetupTokenInput): Promise<VerifiedHarnessSetup> {
  const claims = decodeUnverifiedHmacPayload({
    token: setupToken,
    schema: harnessSetupTokenPayloadSchema,
  });
  if (!claims) throw new HarnessNotAuthenticatedError();

  const verified = await verifyHmacToken({
    token: setupToken,
    accessSecret: deriveAssessmentPushSecret(claims.assessmentId),
    schema: harnessSetupTokenPayloadSchema,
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
  if (joined.captureSettingsSha !== null) {
    throw new HarnessCaptureCommittedError();
  }

  return {
    assessmentId: joined.row.id,
    disclosureVersion: resolveDisclosureVersion(joined.row.disclosureVersion),
  };
}
