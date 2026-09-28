"use client";

import { useId } from "react";
import { FollowUpQuestionList } from "@/app/org/[orgSlug]/components/follow-up-question-list";
import { PresetNumberField } from "@/app/org/[orgSlug]/components/preset-number-field";
import {
  ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS,
  ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS,
  ASSESSMENT_FOLLOW_UP_WINDOW_HOURS_PRESETS,
} from "@/lib/constants/assessments";
import { createFollowUpQuestionDraft } from "@/lib/helpers/assessments/create-follow-up-question-draft";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFollowUpFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Switching it off keeps the questions, so switching back restores them; the
// first switch-on starts a blank question to write rather than an empty list.
/** The recorded follow-up switch and, when it is on, how soon it is due and what it asks. */
export function AssessmentFollowUpFields({ value, onChange }: AssessmentFollowUpFieldsProps) {
  const switchId = useId();

  function handleToggle(isEnabled: boolean) {
    onChange({
      ...value,
      followUpEnabled: isEnabled,
      followUpQuestions:
        isEnabled && value.followUpQuestions.length === 0
          ? [createFollowUpQuestionDraft()]
          : value.followUpQuestions,
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="border-border flex items-center gap-3 rounded-lg border px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Label htmlFor={switchId} className="cursor-pointer">
            Recorded follow-up
          </Label>
          <p className="text-muted-foreground text-xs text-pretty">
            Camera and screen in one take, split into a chapter per question.
          </p>
        </div>
        <Switch
          id={switchId}
          checked={value.followUpEnabled}
          className="cursor-pointer"
          onCheckedChange={handleToggle}
        />
      </div>
      {value.followUpEnabled ? (
        <>
          <PresetNumberField
            label="How soon must they record it?"
            hint="Counted from when they submit."
            presets={ASSESSMENT_FOLLOW_UP_WINDOW_HOURS_PRESETS}
            formatPreset={describeStartWindow}
            unsetLabel={null}
            unit="hours"
            min={ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS}
            max={ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS}
            value={value.followUpWindowHours}
            onChange={(followUpWindowHours) => onChange({ ...value, followUpWindowHours })}
          />
          <FollowUpQuestionList
            questions={value.followUpQuestions}
            onChange={(followUpQuestions) => onChange({ ...value, followUpQuestions })}
          />
        </>
      ) : null}
    </div>
  );
}
