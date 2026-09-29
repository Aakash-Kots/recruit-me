import { describe, expect, test } from "vitest";
import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import { AiKeyAccessDecision, AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { resolveAiKeyAccess } from "@/lib/helpers/ai-key/resolve-ai-key-access";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-27T12:00:00Z");

const ALLOWED_INPUT = {
  status: AssessmentStatus.InProgress,
  dueAt: new Date("2026-09-27T13:00:00Z"),
  enabledProviders: [AiKeyProvider.Anthropic, AiKeyProvider.OpenAi],
  provider: AiKeyProvider.Anthropic,
  hasOrganizationKey: true,
  budgetUsd: 10,
  spentNanoUsd: 0,
  now: NOW,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAiKeyAccess", () => {
  test("allows a live assessment under budget", () => {
    expect(resolveAiKeyAccess(ALLOWED_INPUT)).toBe(AiKeyAccessDecision.Allowed);
  });

  test("closes the key once the assessment leaves in-progress", () => {
    expect(
      resolveAiKeyAccess({
        ...ALLOWED_INPUT,
        status: AssessmentStatus.Submitted,
      }),
    ).toBe(AiKeyAccessDecision.Closed);
  });

  test("expires the key at the due time and without one", () => {
    expect(resolveAiKeyAccess({ ...ALLOWED_INPUT, dueAt: NOW })).toBe(
      AiKeyAccessDecision.Expired,
    );
    expect(resolveAiKeyAccess({ ...ALLOWED_INPUT, dueAt: null })).toBe(
      AiKeyAccessDecision.Expired,
    );
  });

  test("refuses a provider the assessment was not given", () => {
    expect(
      resolveAiKeyAccess({ ...ALLOWED_INPUT, provider: AiKeyProvider.Gemini }),
    ).toBe(AiKeyAccessDecision.ProviderNotEnabled);
  });

  test("refuses a provider whose workspace key was removed", () => {
    expect(
      resolveAiKeyAccess({ ...ALLOWED_INPUT, hasOrganizationKey: false }),
    ).toBe(AiKeyAccessDecision.MissingOrganizationKey);
  });

  test("refuses once spend reaches the budget, and with no budget", () => {
    expect(
      resolveAiKeyAccess({
        ...ALLOWED_INPUT,
        spentNanoUsd: 10 * NANO_USD_PER_USD,
      }),
    ).toBe(AiKeyAccessDecision.OverBudget);
    expect(
      resolveAiKeyAccess({
        ...ALLOWED_INPUT,
        spentNanoUsd: 10 * NANO_USD_PER_USD - 1,
      }),
    ).toBe(AiKeyAccessDecision.Allowed);
    expect(resolveAiKeyAccess({ ...ALLOWED_INPUT, budgetUsd: null })).toBe(
      AiKeyAccessDecision.OverBudget,
    );
  });
});
