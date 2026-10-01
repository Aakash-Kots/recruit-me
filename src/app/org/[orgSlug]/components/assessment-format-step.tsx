"use client";

import { CalendarBlank, type Icon, Timer } from "@phosphor-icons/react";
import { ASSESSMENT_FORMAT_LABELS } from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { withAssessmentFormat } from "@/lib/helpers/assessments/with-assessment-format";
import { cn } from "@/lib/helpers/common/cn";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFormatStepProps = {
  value: RoleAssessmentSettingsDraft;
  /** The format already saved, marked on its card; null when adding a new assessment. */
  savedFormat: AssessmentFormat | null;
  /** Called with the draft switched to the picked format. */
  onPick: (next: RoleAssessmentSettingsDraft) => void;
};

type FormatCardProps = {
  format: AssessmentFormat;
  value: RoleAssessmentSettingsDraft;
  isSaved: boolean;
  onPick: (next: RoleAssessmentSettingsDraft) => void;
};

type FormatCopy = {
  icon: Icon;
  description: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FORMAT_COPY: Record<AssessmentFormat, FormatCopy> = {
  [AssessmentFormat.TakeHome]: {
    icon: CalendarBlank,
    description:
      "They work on it over a few days and submit when they're ready.",
  },
  [AssessmentFormat.Timed]: {
    icon: Timer,
    description:
      "One sitting against a clock that starts when they press Start.",
  },
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function FormatCard({ format, value, isSaved, onPick }: FormatCardProps) {
  const { icon: FormatIcon, description } = FORMAT_COPY[format];
  const isPicked = value.format === format;

  return (
    <button
      type="button"
      aria-pressed={isPicked}
      onClick={() => onPick(withAssessmentFormat(value, format))}
      className={cn(
        "hover:border-primary focus-visible:border-ring focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-4 rounded-xl border p-5 text-left transition-colors outline-none focus-visible:ring-[3px]",
        isPicked ? "border-primary bg-accent/40" : "border-border",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="bg-accent text-accent-foreground flex size-9 items-center justify-center rounded-lg">
          <FormatIcon aria-hidden className="size-5" />
        </span>
        {isSaved ? <Badge variant="outline">Current</Badge> : null}
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-base font-medium">
          {ASSESSMENT_FORMAT_LABELS[format]}
        </span>
        <span className="text-muted-foreground text-sm text-pretty">
          {description}
        </span>
      </span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The format step of assessment setup: two cards, take-home or timed, with the picked one marked. */
export function AssessmentFormatStep({
  value,
  savedFormat,
  onPick,
}: AssessmentFormatStepProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.values(AssessmentFormat).map((format) => (
        <FormatCard
          key={format}
          format={format}
          value={value}
          isSaved={format === savedFormat}
          onPick={onPick}
        />
      ))}
    </div>
  );
}
