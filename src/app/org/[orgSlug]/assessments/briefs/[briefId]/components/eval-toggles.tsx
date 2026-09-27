"use client";

import { Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { saveWorkspaceBriefEvals } from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVALS_AVAILABLE,
} from "@/lib/constants/assessment-evals";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";
import { AlertBanner } from "@/shared-components/alert-banner";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalTogglesProps = {
  organizationId: string;
  briefId: string;
  enabledEvals: AssessmentEval[];
};

type EvalToggleRowProps = {
  evalKey: AssessmentEval;
  isEnabled: boolean;
  isBusy: boolean;
  onToggle: (isEnabled: boolean) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalToggleRow({
  evalKey,
  isEnabled,
  isBusy,
  onToggle,
}: EvalToggleRowProps) {
  const entry = ASSESSMENT_EVAL_CATALOG[evalKey];
  const switchId = `brief-eval-${evalKey}`;

  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Label htmlFor={switchId} className="cursor-pointer">
          {entry.label}
        </Label>
        <p className="text-muted-foreground text-xs text-pretty">
          {entry.description}
        </p>
      </div>
      <Switch
        id={switchId}
        checked={isEnabled}
        disabled={isBusy}
        className="cursor-pointer"
        onCheckedChange={onToggle}
      />
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only evals with a shipped pipeline are listed; the rest stay enabled in the
// stored list so they switch on for new assessments when they ship.
/** The switches that choose which platform evals judge this brief's submissions. */
export function EvalToggles({
  organizationId,
  briefId,
  enabledEvals,
}: EvalTogglesProps) {
  const [savedEvals, setSavedEvals] = useState(enabledEvals);
  const [shownEvals, setShownEvals] = useState(enabledEvals);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleToggle(evalKey: AssessmentEval, isEnabled: boolean) {
    const next = isEnabled
      ? [...shownEvals, evalKey]
      : shownEvals.filter((entry) => entry !== evalKey);
    setShownEvals(next);
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspaceBriefEvals({
        organizationId,
        briefId,
        enabledEvals: next,
      });
      if (!result.ok) {
        setShownEvals(savedEvals);
        setErrorMessage(result.error.message);
        return;
      }

      setSavedEvals(result.data.enabledEvals);
      setShownEvals(result.data.enabledEvals);
    } catch {
      setShownEvals(savedEvals);
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex min-w-0 flex-col py-1">
          <h2 className="text-sm font-semibold">Evals</h2>
          <p className="text-muted-foreground text-xs text-pretty">
            Platform-standard judgements run on every submission, alongside
            your rubric.
          </p>
        </div>
      </ListBoxHeader>

      <ListBoxRows>
        {ASSESSMENT_EVALS_AVAILABLE.map((evalKey) => (
          <EvalToggleRow
            key={evalKey}
            evalKey={evalKey}
            isEnabled={shownEvals.includes(evalKey)}
            isBusy={isBusy}
            onToggle={(isEnabled) => handleToggle(evalKey, isEnabled)}
          />
        ))}
      </ListBoxRows>

      <ListBoxFooter>
        {errorMessage === null ? null : (
          <div className="w-full">
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          </div>
        )}
        <span>Assessments already issued keep the evals they were issued with.</span>
      </ListBoxFooter>
    </ListBox>
  );
}
