"use client";

import { ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS } from "@/lib/constants/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefTitleFieldProps = {
  value: string;
  onChange: (title: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The brief's title, edited in place as the heading of the page it becomes. */
export function BriefTitleField({ value, onChange }: BriefTitleFieldProps) {
  return (
    <input
      aria-label="Brief title"
      value={value}
      maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
      placeholder="Name the take-home"
      className="placeholder:text-muted-foreground/60 w-full bg-transparent text-2xl font-semibold tracking-tight outline-none"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
