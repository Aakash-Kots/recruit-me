import { env } from "@/env";
import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { CandidateAiKey } from "@/lib/types/ai-keys";
import type { Assessment } from "@/server/db/types";
import { mintCandidateAiKey } from "@/server/services/ai-key/mint-candidate-ai-key";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Shown only while the proxy would accept it: in progress, with a deadline to
// expire at, and a public API origin for the candidate's tools to reach.
/** The AI key a candidate sees on their assessment, or null when there is none to use. */
export async function readCandidateAiKey(
  row: Assessment,
): Promise<CandidateAiKey | null> {
  const providers = toAiKeyProviders(row.aiKeyProviders);
  const apiOrigin = env.WORKBENCH_API_PUBLIC_URL;
  if (
    toAssessmentStatus(row.status) !== AssessmentStatus.InProgress ||
    row.dueAt === null ||
    providers.length === 0 ||
    row.aiBudgetUsd === null ||
    apiOrigin === undefined
  ) {
    return null;
  }

  return {
    token: await mintCandidateAiKey({ assessmentId: row.id, dueAt: row.dueAt }),
    apiOrigin,
    providers,
    expiresAt: row.dueAt,
    budgetUsd: row.aiBudgetUsd,
    spentUsd: row.aiSpentNanoUsd / NANO_USD_PER_USD,
  };
}
