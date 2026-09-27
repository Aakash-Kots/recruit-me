"use client";

import { ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS } from "@/lib/constants/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefTitleFieldProps = {
  value: string;
  isBusy: boolean;
  onChange: (title: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The brief's title, edited in place as the heading of the page it becomes. */
export function BriefTitleField({ value, isBusy, onChange }: BriefTitleFieldProps) {
  return (
    <input
      aria-label="Brief title"
      value={value}
      maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
      placeholder="Name the take-home"
      disabled={isBusy}
      className="placeholder:text-muted-foreground/60 w-full bg-transparent text-2xl font-semibold tracking-tight outline-none disabled:opacity-50"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
