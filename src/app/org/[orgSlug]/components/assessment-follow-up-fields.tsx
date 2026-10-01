"use client";

import { type Icon, ProhibitInset, VideoCamera } from "@phosphor-icons/react";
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
import { cn } from "@/lib/helpers/common/cn";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import { Rise } from "@/shared-components/rise";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Whether the assessment ends at submission or adds a recorded follow-up. */
enum FollowUpChoice {
  None = "none",
  Record = "record",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFollowUpFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

type FollowUpChoiceOption = {
  choice: FollowUpChoice;
  icon: Icon;
  label: string;
  description: string;
};

type FollowUpChoiceCardProps = {
  idPrefix: string;
  option: FollowUpChoiceOption;
  /** A one-line card, once a follow-up is on and its questions need the room. */
  isCompact: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FOLLOW_UP_CHOICE_OPTIONS: readonly FollowUpChoiceOption[] = [
  {
    choice: FollowUpChoice.None,
    icon: ProhibitInset,
    label: "No follow-up",
    description: "The submission is the end.",
  },
  {
    choice: FollowUpChoice.Record,
    icon: VideoCamera,
    label: "Record a follow-up",
    description:
      "Camera and screen in one take, split into a chapter per question.",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// One shape in both states, so shrinking is a CSS transition of padding, icon
// size and the description's grid row, and the questions below reflow with it.
function FollowUpChoiceCard({
  idPrefix,
  option,
  isCompact,
}: FollowUpChoiceCardProps) {
  const itemId = `${idPrefix}-follow-up-${option.choice}`;
  const ChoiceIcon = option.icon;

  return (
    <Label
      htmlFor={itemId}
      className={cn(
        "border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 hover:border-primary flex cursor-pointer flex-col items-stretch gap-0 rounded-xl border font-normal transition-[padding,border-color,background-color] duration-300 ease-out motion-reduce:transition-none",
        isCompact ? "px-3 py-2.5" : "p-4",
      )}
    >
      <span className="flex items-center gap-3">
        <span
          className={cn(
            "bg-accent text-accent-foreground flex shrink-0 items-center justify-center rounded-lg transition-[width,height] duration-300 ease-out motion-reduce:transition-none",
            isCompact ? "size-7" : "size-9",
          )}
        >
          <ChoiceIcon
            aria-hidden
            className={cn(
              "transition-[width,height] duration-300 ease-out motion-reduce:transition-none",
              isCompact ? "size-4" : "size-5",
            )}
          />
        </span>
        <span className="flex-1 text-sm font-medium">{option.label}</span>
        <RadioGroupItem
          id={itemId}
          value={option.choice}
          className="cursor-pointer"
        />
      </span>
      <span
        aria-hidden={isCompact}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
          isCompact
            ? "grid-rows-[0fr] opacity-0"
            : "grid-rows-[1fr] opacity-100",
        )}
      >
        <span className="min-h-0 overflow-hidden">
          <span className="text-muted-foreground block pt-3 text-xs leading-snug text-pretty">
            {option.description}
          </span>
        </span>
      </span>
    </Label>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Switching it off keeps the questions, so switching back restores them; the
// first switch-on starts a blank question to write rather than an empty list.
// Once on, the choice shrinks to one line so the questions sit near the top.
/** No follow-up or a recorded one and, when recorded, what it asks and how soon it is due. */
export function AssessmentFollowUpFields({
  value,
  onChange,
}: AssessmentFollowUpFieldsProps) {
  const idPrefix = useId();

  function handleChoice(choice: string) {
    const isEnabled = choice === FollowUpChoice.Record;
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
    <div className="flex flex-col gap-6">
      <RadioGroup
        aria-label="Add a recorded follow-up?"
        value={
          value.followUpEnabled ? FollowUpChoice.Record : FollowUpChoice.None
        }
        className="grid gap-3 sm:grid-cols-2"
        onValueChange={handleChoice}
      >
        {FOLLOW_UP_CHOICE_OPTIONS.map((option) => (
          <FollowUpChoiceCard
            key={option.choice}
            idPrefix={idPrefix}
            option={option}
            isCompact={value.followUpEnabled}
          />
        ))}
      </RadioGroup>
      {value.followUpEnabled ? (
        <Rise at={0.12} className="flex flex-col gap-6">
          <FollowUpQuestionList
            questions={value.followUpQuestions}
            onChange={(followUpQuestions) =>
              onChange({ ...value, followUpQuestions })
            }
          />
          <PresetNumberField
            label="Due within"
            hint="Counted from when they submit."
            presets={ASSESSMENT_FOLLOW_UP_WINDOW_HOURS_PRESETS}
            formatPreset={describeStartWindow}
            unsetLabel={null}
            unit="hours"
            min={ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS}
            max={ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS}
            value={value.followUpWindowHours}
            onChange={(followUpWindowHours) =>
              onChange({ ...value, followUpWindowHours })
            }
          />
        </Rise>
      ) : null}
    </div>
  );
}
