import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import { AiKeyAccessDecision, type AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAiKeyAccessInput = {
  status: AssessmentStatus;
  dueAt: Date | null;
  enabledProviders: readonly AiKeyProvider[];
  provider: AiKeyProvider;
  hasOrganizationKey: boolean;
  budgetUsd: number | null;
  spentNanoUsd: number;
  now: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Judged on every request rather than baked into the key, so a submit, a
// collection, or a removed workspace key cuts access with no revocation step.
/** Whether a candidate key may call a provider right now, and why not when it may not. */
export function resolveAiKeyAccess({
  status,
  dueAt,
  enabledProviders,
  provider,
  hasOrganizationKey,
  budgetUsd,
  spentNanoUsd,
  now,
}: ResolveAiKeyAccessInput): AiKeyAccessDecision {
  if (status !== AssessmentStatus.InProgress) return AiKeyAccessDecision.Closed;
  if (dueAt === null || dueAt.getTime() <= now.getTime()) {
    return AiKeyAccessDecision.Expired;
  }
  if (!enabledProviders.includes(provider)) {
    return AiKeyAccessDecision.ProviderNotEnabled;
  }
  if (!hasOrganizationKey) return AiKeyAccessDecision.MissingOrganizationKey;
  if (budgetUsd === null || spentNanoUsd >= budgetUsd * NANO_USD_PER_USD) {
    return AiKeyAccessDecision.OverBudget;
  }
  return AiKeyAccessDecision.Allowed;
}
