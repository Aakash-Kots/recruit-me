"use client";

import { useId } from "react";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVALS_AVAILABLE,
} from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
  ASSESSMENT_MAX_START_WINDOW_HOURS,
  ASSESSMENT_MIN_START_WINDOW_HOURS,
  ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_TIME_LIMIT_PRESETS,
} from "@/lib/constants/assessments";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import { Switch } from "@/shadcn-components/switch";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSettingsFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  isBusy: boolean;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

type SettingsFieldProps = AssessmentSettingsFieldsProps & {
  idPrefix: string;
};

type EnvironmentOption = {
  environment: AssessmentEnvironment;
  description: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FORMAT_DESCRIPTIONS: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]:
    "Candidates work over several days and submit when they're done.",
  [AssessmentFormat.Timed]:
    "The clock starts when the candidate presses Start and can't be paused. Their last pushed commit is collected when time runs out.",
};

const ENVIRONMENT_OPTIONS: readonly EnvironmentOption[] = [
  {
    environment: AssessmentEnvironment.Local,
    description:
      "The candidate clones the repository and works in their usual editor.",
  },
  {
    environment: AssessmentEnvironment.Workbench,
    description:
      "The candidate works in a sandbox in the browser and connects their own Claude subscription to it.",
  },
  {
    environment: AssessmentEnvironment.OwnHarness,
    description:
      "The candidate works on their own machine and installs a hook that pushes their activity here as they go.",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A timed format needs a limit, so switching to it seeds the default rather
// than leaving an empty field the save would refuse.
function FormatField({ value, isBusy, onChange }: SettingsFieldProps) {
  function handleFormatChange(format: AssessmentFormat) {
    onChange({
      ...value,
      format,
      timeLimitMinutes:
        format === AssessmentFormat.Timed && value.timeLimitMinutes.trim() === ""
          ? String(ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES)
          : value.timeLimitMinutes,
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label>Format</Label>
      <SegmentedControl
        selection={SegmentedControlSelection.Single}
        size={SegmentedControlSize.Lg}
        ariaLabel="Format"
        value={value.format}
        isDisabled={isBusy}
        onValueChange={handleFormatChange}
        options={Object.values(AssessmentFormat).map((format) => ({
          value: format,
          label: ASSESSMENT_FORMAT_LABELS[format],
        }))}
      />
      <p className="text-muted-foreground text-xs text-pretty">
        {FORMAT_DESCRIPTIONS[value.format]}
      </p>
    </div>
  );
}

function TimedFields({ idPrefix, value, isBusy, onChange }: SettingsFieldProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-time-limit`}>Time limit (minutes)</Label>
        <div className="flex flex-wrap gap-1.5">
          {ASSESSMENT_TIMED_TIME_LIMIT_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={
                Number(value.timeLimitMinutes) === preset ? "secondary" : "outline"
              }
              disabled={isBusy}
              className="cursor-pointer"
              onClick={() =>
                onChange({ ...value, timeLimitMinutes: String(preset) })
              }
            >
              {preset} min
            </Button>
          ))}
        </div>
        <Input
          id={`${idPrefix}-time-limit`}
          type="number"
          inputMode="numeric"
          value={value.timeLimitMinutes}
          min={ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES}
          max={ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES}
          disabled={isBusy}
          onChange={(event) =>
            onChange({ ...value, timeLimitMinutes: event.target.value })
          }
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-start-window`}>
          Start window (hours, optional)
        </Label>
        <p className="text-muted-foreground text-xs text-pretty">
          How long they have to press Start after accepting. Leave empty to use
          the invitation&apos;s expiry. Never less than an hour.
        </p>
        <Input
          id={`${idPrefix}-start-window`}
          type="number"
          inputMode="numeric"
          value={value.startWindowHours}
          min={ASSESSMENT_MIN_START_WINDOW_HOURS}
          max={ASSESSMENT_MAX_START_WINDOW_HOURS}
          disabled={isBusy}
          onChange={(event) =>
            onChange({ ...value, startWindowHours: event.target.value })
          }
        />
      </div>
    </div>
  );
}

function TakeHomeFields({ idPrefix, value, isBusy, onChange }: SettingsFieldProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-hours`}>Expected hours</Label>
        <Input
          id={`${idPrefix}-hours`}
          type="number"
          inputMode="numeric"
          value={value.expectedHours}
          min={ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS}
          max={ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS}
          disabled={isBusy}
          onChange={(event) =>
            onChange({ ...value, expectedHours: event.target.value })
          }
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-days`}>Days to submit</Label>
        <Input
          id={`${idPrefix}-days`}
          type="number"
          inputMode="numeric"
          value={value.deadlineDays}
          min={ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS}
          max={ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS}
          disabled={isBusy}
          onChange={(event) =>
            onChange({ ...value, deadlineDays: event.target.value })
          }
        />
      </div>
    </div>
  );
}

function EnvironmentField({ idPrefix, value, isBusy, onChange }: SettingsFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Where candidates work</Label>
      <RadioGroup
        value={value.environment}
        disabled={isBusy}
        className="grid gap-2 sm:grid-cols-2"
        onValueChange={(selected) =>
          onChange({ ...value, environment: toAssessmentEnvironment(selected) })
        }
      >
        {ENVIRONMENT_OPTIONS.map((option) => (
          <Label
            key={option.environment}
            htmlFor={`${idPrefix}-environment-${option.environment}`}
            className="border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex cursor-pointer items-start gap-2.5 rounded-md border p-3 font-normal"
          >
            <RadioGroupItem
              id={`${idPrefix}-environment-${option.environment}`}
              value={option.environment}
              className="mt-0.5 cursor-pointer"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                {ASSESSMENT_ENVIRONMENT_LABELS[option.environment]}
              </span>
              <span className="text-muted-foreground text-xs text-pretty">
                {option.description}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

// Only evals with a shipped pipeline are listed; the rest stay in the stored
// list so they switch on for new attempts when they ship.
function EvalFields({ idPrefix, value, isBusy, onChange }: SettingsFieldProps) {
  function handleToggle(evalKey: AssessmentEval, isEnabled: boolean) {
    onChange({
      ...value,
      enabledEvals: isEnabled
        ? [...value.enabledEvals, evalKey]
        : value.enabledEvals.filter((entry) => entry !== evalKey),
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label>Evals</Label>
      <p className="text-muted-foreground text-xs text-pretty">
        Platform-standard judgements run on every submission.
      </p>
      <div className="border-border divide-border flex flex-col divide-y rounded-md border">
        {ASSESSMENT_EVALS_AVAILABLE.map((evalKey) => {
          const entry = ASSESSMENT_EVAL_CATALOG[evalKey];
          const switchId = `${idPrefix}-eval-${evalKey}`;
          return (
            <div key={evalKey} className="flex items-center gap-3 px-3 py-2.5">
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
                checked={value.enabledEvals.includes(evalKey)}
                disabled={isBusy}
                className="cursor-pointer"
                onCheckedChange={(isEnabled) => handleToggle(evalKey, isEnabled)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Controlled and save-less, so the add dialog and the settings dialog each own
// their draft and their save.
/** The fields for how a role gives out an assessment: format, time, environment and evals. */
export function AssessmentSettingsFields({
  value,
  isBusy,
  onChange,
}: AssessmentSettingsFieldsProps) {
  const idPrefix = useId();
  const fieldProps = { idPrefix, value, isBusy, onChange };

  return (
    <div className="flex flex-col gap-5">
      <FormatField {...fieldProps} />
      {value.format === AssessmentFormat.Timed ? (
        <TimedFields {...fieldProps} />
      ) : (
        <TakeHomeFields {...fieldProps} />
      )}
      <EnvironmentField {...fieldProps} />
      <EvalFields {...fieldProps} />
    </div>
  );
}
