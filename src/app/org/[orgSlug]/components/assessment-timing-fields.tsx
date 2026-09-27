"use client";

import { useId, useRef, useState } from "react";
import {
  ASSESSMENT_BRIEF_DEADLINE_DAYS_PRESETS,
  ASSESSMENT_BRIEF_EXPECTED_HOURS_PRESETS,
  ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
  ASSESSMENT_MAX_START_WINDOW_HOURS,
  ASSESSMENT_MIN_START_WINDOW_HOURS,
  ASSESSMENT_START_WINDOW_HOURS_PRESETS,
  ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_TIME_LIMIT_PRESETS,
} from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shadcn-components/input-group";
import { Label } from "@/shadcn-components/label";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The preset-row choices that are not a preset number. */
enum PresetChoice {
  Unset = "unset",
  Custom = "custom",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTimingFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

type PresetFieldProps = {
  label: string;
  hint: string | null;
  presets: readonly number[];
  formatPreset: (preset: number) => string;
  /** A leading choice that leaves the field empty; null offers none. */
  unsetLabel: string | null;
  unit: string;
  min: number;
  max: number;
  value: string;
  onChange: (next: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A value matching no preset opens as Custom, and Custom stays chosen while the
// typed number happens to match one, so the input never vanishes mid-edit.
function PresetField({
  label,
  hint,
  presets,
  formatPreset,
  unsetLabel,
  unit,
  min,
  max,
  value,
  onChange,
}: PresetFieldProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const trimmedValue = value.trim();
  const [isCustom, setIsCustom] = useState(
    () =>
      !(trimmedValue === "" && unsetLabel !== null) &&
      !presets.some((preset) => String(preset) === trimmedValue),
  );

  const selectedChoice = isCustom
    ? PresetChoice.Custom
    : trimmedValue === ""
      ? PresetChoice.Unset
      : trimmedValue;
  const options = [
    ...(unsetLabel === null ? [] : [{ value: PresetChoice.Unset, label: unsetLabel }]),
    ...presets.map((preset) => ({ value: String(preset), label: formatPreset(preset) })),
    { value: PresetChoice.Custom, label: "Custom" },
  ];

  function handleChoice(choice: string) {
    if (choice === PresetChoice.Custom) {
      setIsCustom(true);
      requestAnimationFrame(() => inputRef.current?.select());
      return;
    }
    setIsCustom(false);
    onChange(choice === PresetChoice.Unset ? "" : choice);
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={isCustom ? inputId : undefined}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl
            selection={SegmentedControlSelection.Single}
            ariaLabel={label}
            value={selectedChoice}
            onValueChange={handleChoice}
            options={options}
          />
        </div>
        {isCustom ? (
          <InputGroup className="w-32">
            <InputGroupInput
              ref={inputRef}
              id={inputId}
              type="number"
              inputMode="numeric"
              value={value}
              min={min}
              max={max}
              onChange={(event) => onChange(event.target.value)}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>{unit}</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        ) : null}
      </div>
      {hint === null ? null : (
        <p className="text-muted-foreground text-xs text-pretty">{hint}</p>
      )}
    </div>
  );
}

function TakeHomeFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <>
      <PresetField
        label="How much work is it?"
        hint={null}
        presets={ASSESSMENT_BRIEF_EXPECTED_HOURS_PRESETS}
        formatPreset={(hours) => pluralize(hours, "hour")}
        unsetLabel={null}
        unit="hours"
        min={ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS}
        max={ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS}
        value={value.expectedHours}
        onChange={(expectedHours) => onChange({ ...value, expectedHours })}
      />
      <PresetField
        label="How long do they have?"
        hint={null}
        presets={ASSESSMENT_BRIEF_DEADLINE_DAYS_PRESETS}
        formatPreset={(days) => pluralize(days, "day")}
        unsetLabel={null}
        unit="days"
        min={ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS}
        max={ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS}
        value={value.deadlineDays}
        onChange={(deadlineDays) => onChange({ ...value, deadlineDays })}
      />
    </>
  );
}

// Leaving the start window empty means the invitation's own expiry, so that is
// offered as the first choice rather than as a blank input.
function TimedFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <>
      <PresetField
        label="How long do they get?"
        hint="The clock can't be paused. Their last push is collected when time runs out."
        presets={ASSESSMENT_TIMED_TIME_LIMIT_PRESETS}
        formatPreset={(minutes) =>
          minutes > 60 && minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`
        }
        unsetLabel={null}
        unit="min"
        min={ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES}
        max={ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES}
        value={value.timeLimitMinutes}
        onChange={(timeLimitMinutes) => onChange({ ...value, timeLimitMinutes })}
      />
      <PresetField
        label="How soon must they start?"
        hint={null}
        presets={ASSESSMENT_START_WINDOW_HOURS_PRESETS}
        formatPreset={describeStartWindow}
        unsetLabel="Before the invite expires"
        unit="hours"
        min={ASSESSMENT_MIN_START_WINDOW_HOURS}
        max={ASSESSMENT_MAX_START_WINDOW_HOURS}
        value={value.startWindowHours}
        onChange={(startWindowHours) => onChange({ ...value, startWindowHours })}
      />
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The timing questions for the draft's format, each a row of presets with a Custom escape. */
export function AssessmentTimingFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <div className="flex flex-col gap-5">
      {value.format === AssessmentFormat.Timed ? (
        <TimedFields value={value} onChange={onChange} />
      ) : (
        <TakeHomeFields value={value} onChange={onChange} />
      )}
    </div>
  );
}
