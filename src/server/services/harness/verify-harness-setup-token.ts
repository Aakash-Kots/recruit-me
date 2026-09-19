import { eq } from "drizzle-orm";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { HarnessNotAuthenticatedError } from "@/lib/errors/harness";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import {
  decodeUnverifiedHmacPayload,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { harnessSetupTokenPayloadSchema } from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { deriveAssessmentPushSecret } from "@/server/services/workbench/helpers";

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
// since a candidate exchanges it before the first hook has fired.
/** Resolve the setup token the install one-liner presents to the assessment it may connect. */
export async function verifyHarnessSetupToken({
  setupToken,
  database = db,
}: VerifyHarnessSetupTokenInput): Promise<AuthenticatedHarness> {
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

  const [row] = await database
    .select()
    .from(assessment)
    .where(eq(assessment.id, verified.assessmentId))
    .limit(1);
  if (
    !row ||
    toAssessmentEnvironment(row.environment) !== AssessmentEnvironment.OwnHarness
  ) {
    throw new HarnessNotAuthenticatedError();
  }

  return { assessmentId: row.id };
}
