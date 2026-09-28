"use client";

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
import { AssessmentFormat } from "@/lib/enums/assessments";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";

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

// Leaving the start window empty means the invitation's own expiry, so that is
// offered as the first choice rather than as a blank input.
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
