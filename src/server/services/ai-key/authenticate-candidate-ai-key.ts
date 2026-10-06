import { and, eq } from "drizzle-orm";
import {
  AI_KEY_PROVIDER_LABELS,
  CANDIDATE_AI_KEY_PREFIX,
} from "@/lib/constants/ai-keys";
import { AiKeyAccessDecision, type AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AiKeyBudgetExhaustedError,
  AiKeyForbiddenError,
  AiKeyNotAuthenticatedError,
} from "@/lib/errors/ai-keys";
import { resolveAiKeyAccess } from "@/lib/helpers/ai-key/resolve-ai-key-access";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import {
  decodeUnverifiedHmacPayload,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { candidateAiKeyPayloadSchema } from "@/lib/schemas";
import type { AuthenticatedAiKey } from "@/lib/types/ai-keys";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, organizationAiKey } from "@/server/db/schema";
import { decryptSecret } from "@/server/lib/crypto/encrypt-secret";
import { deriveAssessmentAiKeySecret } from "@/server/services/harness/derive-assessment-secrets";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateCandidateAiKeyInput = {
  token: string;
  provider: AiKeyProvider;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A forged key and a malformed one are the same error. Past the signature the
// candidate owns the key, so each refusal names its reason for their CLI to print.
/** Resolve a candidate AI key to the workspace key it may spend on this provider right now. */
export async function authenticateCandidateAiKey({
  token,
  provider,
  now,
  database = db,
}: AuthenticateCandidateAiKeyInput): Promise<AuthenticatedAiKey> {
  if (!token.startsWith(CANDIDATE_AI_KEY_PREFIX)) {
    throw new AiKeyNotAuthenticatedError();
  }
  const signed = token.slice(CANDIDATE_AI_KEY_PREFIX.length);

  // Read unverified only to pick the verifying secret; a forged payload fails
  // the signed verify that follows.
  const claims = decodeUnverifiedHmacPayload({
    token: signed,
    schema: candidateAiKeyPayloadSchema,
  });
  if (!claims) throw new AiKeyNotAuthenticatedError();

  const verified = await verifyHmacToken({
    token: signed,
    accessSecret: deriveAssessmentAiKeySecret(claims.assessmentId),
    schema: candidateAiKeyPayloadSchema,
  });
  if (!verified) {
    throw new AiKeyNotAuthenticatedError(
      claims.expiresAt <= now.getTime()
        ? "This AI key expired at the assessment deadline"
        : undefined,
    );
  }

  const [row] = await database
    .select({
      status: assessment.status,
      dueAt: assessment.dueAt,
      aiKeyProviders: assessment.aiKeyProviders,
      aiBudgetUsd: assessment.aiBudgetUsd,
      aiSpentNanoUsd: assessment.aiSpentNanoUsd,
      encryptedKey: organizationAiKey.encryptedKey,
    })
    .from(assessment)
    .leftJoin(
      organizationAiKey,
      and(
        eq(organizationAiKey.organizationId, assessment.organizationId),
        eq(organizationAiKey.provider, provider),
      ),
    )
    .where(eq(assessment.id, verified.assessmentId))
    .limit(1);
  if (!row) throw new AiKeyNotAuthenticatedError();

  const label = AI_KEY_PROVIDER_LABELS[provider];
  const decision = resolveAiKeyAccess({
    status: toAssessmentStatus(row.status),
    dueAt: row.dueAt,
    enabledProviders: toAiKeyProviders(row.aiKeyProviders),
    provider,
    hasOrganizationKey: row.encryptedKey !== null,
    budgetUsd: row.aiBudgetUsd,
    spentNanoUsd: row.aiSpentNanoUsd,
    now,
  });

  switch (decision) {
    case AiKeyAccessDecision.Expired:
      throw new AiKeyNotAuthenticatedError(
        "This AI key expired at the assessment deadline",
      );
    case AiKeyAccessDecision.Closed:
      throw new AiKeyForbiddenError(
        "This assessment is no longer in progress, so its AI key has stopped working",
      );
    case AiKeyAccessDecision.ProviderNotEnabled:
      throw new AiKeyForbiddenError(`This AI key does not cover ${label}`);
    case AiKeyAccessDecision.MissingOrganizationKey:
      throw new AiKeyForbiddenError(
        `The company no longer provides a ${label} key`,
      );
    case AiKeyAccessDecision.OverBudget:
      throw new AiKeyBudgetExhaustedError();
    case AiKeyAccessDecision.Allowed:
      break;
  }
  if (row.encryptedKey === null) throw new AiKeyNotAuthenticatedError();

  return {
    assessmentId: verified.assessmentId,
    provider,
    providerApiKey: decryptSecret(row.encryptedKey),
  };
}
