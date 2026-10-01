"use client";

import { useId } from "react";
import { PresetNumberField } from "@/app/org/[orgSlug]/components/preset-number-field";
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
import {
  SIMULATION_TIME_LIMIT_MAX_MINUTES,
  SIMULATION_TIME_LIMIT_MIN_MINUTES,
  SIMULATION_TIME_LIMIT_PRESETS_MINUTES,
} from "@/lib/constants/simulations";
import { AssessmentFormat, AssessmentKind } from "@/lib/enums/assessments";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTimingFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TakeHomeFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <>
      <PresetNumberField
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
      <PresetNumberField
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

/** Whether a timed attempt records the candidate's screen and mic. */
function ScreenRecordingSwitch({ value, onChange }: AssessmentTimingFieldsProps) {
  const switchId = useId();

  return (
    <div className="border-border flex items-center gap-3 rounded-lg border px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Label htmlFor={switchId} className="cursor-pointer">
          Record screen + audio
        </Label>
        <p className="text-muted-foreground text-xs text-pretty">
          Their whole screen and mic, from Start until their work is collected.
        </p>
      </div>
      <Switch
        id={switchId}
        checked={value.screenRecordingRequired}
        className="cursor-pointer"
        onCheckedChange={(screenRecordingRequired) =>
          onChange({ ...value, screenRecordingRequired })
        }
      />
    </div>
  );
}

// Leaving the start window empty means the invitation's own expiry, so that is
// offered as the first choice rather than as a blank input.
function StartWindowField({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <PresetNumberField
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
  );
}

function TimedFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <>
      <PresetNumberField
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
      <StartWindowField value={value} onChange={onChange} />
      <ScreenRecordingSwitch value={value} onChange={onChange} />
    </>
  );
}

// The call itself is recorded, so there is no screen recording switch.
function SimulationFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <>
      <PresetNumberField
        label="How long do they get?"
        hint="Reading the case notes and the call both count. The clock can't be paused."
        presets={SIMULATION_TIME_LIMIT_PRESETS_MINUTES}
        formatPreset={(minutes) => `${minutes} min`}
        unsetLabel={null}
        unit="min"
        min={SIMULATION_TIME_LIMIT_MIN_MINUTES}
        max={SIMULATION_TIME_LIMIT_MAX_MINUTES}
        value={value.timeLimitMinutes}
        onChange={(timeLimitMinutes) => onChange({ ...value, timeLimitMinutes })}
      />
      <StartWindowField value={value} onChange={onChange} />
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The timing questions for the draft's kind and format, each a row of presets with a Custom escape. */
export function AssessmentTimingFields({ value, onChange }: AssessmentTimingFieldsProps) {
  return (
    <div className="flex flex-col gap-5">
      {value.kind === AssessmentKind.Simulation ? (
        <SimulationFields value={value} onChange={onChange} />
      ) : value.format === AssessmentFormat.Timed ? (
        <TimedFields value={value} onChange={onChange} />
      ) : (
        <TakeHomeFields value={value} onChange={onChange} />
      )}
    </div>
  );
}
