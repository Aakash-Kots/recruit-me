"use client";

import { useId } from "react";
import {
  ASSESSMENT_EVAL_CATALOG,
  OBSERVED_WORKFLOW_PROVIDER_NOTE,
} from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { listConfigurableAssessmentEvals } from "@/lib/helpers/assessment-evals/list-configurable-assessment-evals";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentEvalFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only evals with a shipped pipeline, and observed workflow only on a recorded
// timed setup, are listed; the rest stay in the stored list untouched.
/** A switch per eval that runs on every submission. */
export function AssessmentEvalFields({ value, onChange }: AssessmentEvalFieldsProps) {
  const idPrefix = useId();

  function handleToggle(evalKey: AssessmentEval, isEnabled: boolean) {
    onChange({
      ...value,
      enabledEvals: isEnabled
        ? [...value.enabledEvals, evalKey]
        : value.enabledEvals.filter((entry) => entry !== evalKey),
    });
  }

  return (
    <div className="border-border divide-border flex flex-col divide-y rounded-lg border">
      {listConfigurableAssessmentEvals(value).map((evalKey) => {
        const entry = ASSESSMENT_EVAL_CATALOG[evalKey];
        const switchId = `${idPrefix}-eval-${evalKey}`;
        return (
          <div key={evalKey} className="flex items-center gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Label htmlFor={switchId} className="cursor-pointer">
                {entry.label}
              </Label>
              <p className="text-muted-foreground text-xs text-pretty">{entry.question}</p>
              {evalKey === AssessmentEval.ObservedWorkflow && (
                <p className="text-muted-foreground text-xs text-pretty">
                  {OBSERVED_WORKFLOW_PROVIDER_NOTE}
                </p>
              )}
            </div>
            <Switch
              id={switchId}
              checked={value.enabledEvals.includes(evalKey)}
              className="cursor-pointer"
              onCheckedChange={(isEnabled) => handleToggle(evalKey, isEnabled)}
            />
          </div>
        );
      })}
    </div>
  );
}
