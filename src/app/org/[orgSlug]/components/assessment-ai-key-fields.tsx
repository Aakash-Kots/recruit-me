"use client";

import Link from "next/link";
import { useId } from "react";
import { PresetNumberField } from "@/app/org/[orgSlug]/components/preset-number-field";
import {
  AI_BUDGET_DEFAULT_USD,
  AI_BUDGET_MAX_USD,
  AI_BUDGET_MIN_USD,
  AI_BUDGET_PRESETS_USD,
  AI_KEY_PROVIDER_LABELS,
  AI_KEY_PROVIDERS,
} from "@/lib/constants/ai-keys";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentAiKeyFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  /** Providers the workspace holds a key for; only these can be switched on. */
  heldAiKeyProviders: readonly AiKeyProvider[];
  /** Where workspace keys are added. */
  settingsHref: string;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Turning the first provider on seeds the default budget, since the save refuses
// providers without one. A provider whose key was removed can still be turned off.
/** A switch per provider the candidate's key can spend on, and the budget it stops at. */
export function AssessmentAiKeyFields({
  value,
  heldAiKeyProviders,
  settingsHref,
  onChange,
}: AssessmentAiKeyFieldsProps) {
  const idPrefix = useId();

  function handleToggle(provider: AiKeyProvider, isEnabled: boolean) {
    const aiKeyProviders = isEnabled
      ? [...value.aiKeyProviders, provider]
      : value.aiKeyProviders.filter((entry) => entry !== provider);
    onChange({
      ...value,
      aiKeyProviders,
      aiBudgetUsd:
        aiKeyProviders.length > 0 && value.aiBudgetUsd.trim() === ""
          ? String(AI_BUDGET_DEFAULT_USD)
          : value.aiBudgetUsd,
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="border-border divide-border flex flex-col divide-y rounded-lg border">
        {AI_KEY_PROVIDERS.map((provider) => {
          const switchId = `${idPrefix}-ai-key-${provider}`;
          const isHeld = heldAiKeyProviders.includes(provider);
          const isEnabled = value.aiKeyProviders.includes(provider);
          return (
            <div key={provider} className="flex items-center gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Label htmlFor={switchId} className="cursor-pointer">
                  {AI_KEY_PROVIDER_LABELS[provider]}
                </Label>
                {isHeld ? null : (
                  <p className="text-muted-foreground text-xs text-pretty">
                    Add a {AI_KEY_PROVIDER_LABELS[provider]} key in{" "}
                    <Link
                      href={settingsHref}
                      className="text-foreground cursor-pointer underline underline-offset-2"
                    >
                      workspace settings
                    </Link>{" "}
                    first.
                  </p>
                )}
              </div>
              <Switch
                id={switchId}
                checked={isEnabled}
                disabled={!isHeld && !isEnabled}
                className="cursor-pointer"
                onCheckedChange={(checked) => handleToggle(provider, checked)}
              />
            </div>
          );
        })}
      </div>
      {value.aiKeyProviders.length === 0 ? null : (
        <PresetNumberField
          label="Budget per candidate"
          hint="The key stops working once this much is spent."
          presets={AI_BUDGET_PRESETS_USD}
          formatPreset={(usd) => `$${usd}`}
          unsetLabel={null}
          unit="USD"
          min={AI_BUDGET_MIN_USD}
          max={AI_BUDGET_MAX_USD}
          value={value.aiBudgetUsd}
          onChange={(aiBudgetUsd) => onChange({ ...value, aiBudgetUsd })}
        />
      )}
    </div>
  );
}
