"use client";

import { ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS } from "@/lib/constants/assessments";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shadcn-components/input-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentNameStepProps = {
  value: string;
  onChange: (title: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The name step of setting up a new assessment: one title field with a character count. */
export function AssessmentNameStep({ value, onChange }: AssessmentNameStepProps) {
  return (
    <InputGroup className="h-12">
      <InputGroupInput
        aria-label="Assessment name"
        autoFocus
        maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
        placeholder="e.g. Rate limiter take-home"
        className="text-base"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText className="font-mono text-xs tabular-nums">
          {value.length}/{ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
        </InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}
