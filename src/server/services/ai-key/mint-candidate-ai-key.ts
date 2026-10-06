import { CANDIDATE_AI_KEY_PREFIX } from "@/lib/constants/ai-keys";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type { CandidateAiKeyPayload } from "@/lib/schemas";
import { deriveAssessmentAiKeySecret } from "@/server/services/harness/derive-assessment-secrets";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintCandidateAiKeyInput = {
  assessmentId: string;
  dueAt: Date;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No key table: signing is deterministic, so every page load re-renders the same
// key for the same deadline, and the proxy re-checks the assessment per request.
/** The candidate's proxy key for an assessment, valid until its deadline. */
export async function mintCandidateAiKey({
  assessmentId,
  dueAt,
}: MintCandidateAiKeyInput): Promise<string> {
  const payload: CandidateAiKeyPayload = {
    assessmentId,
    expiresAt: dueAt.getTime(),
  };
  const token = await signHmacToken({
    payload,
    accessSecret: deriveAssessmentAiKeySecret(assessmentId),
  });
  return `${CANDIDATE_AI_KEY_PREFIX}${token}`;
}
