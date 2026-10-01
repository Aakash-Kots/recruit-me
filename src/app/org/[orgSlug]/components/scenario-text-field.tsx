"use client";

import { useId } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/shadcn-components/input-group";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScenarioTextFieldProps = {
  label: string;
  /** A line under the label on what to write; null for none. */
  hint: string | null;
  value: string;
  maxLength: number;
  placeholder: string;
  /** One row is a single-line input; more is a textarea. */
  rows: number;
  onChange: (next: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One labelled scenario text field with a character count against its cap. */
export function ScenarioTextField({
  label,
  hint,
  value,
  maxLength,
  placeholder,
  rows,
  onChange,
}: ScenarioTextFieldProps) {
  const fieldId = useId();
  const hintId = useId();

  const controlProps = {
    id: fieldId,
    value,
    maxLength,
    placeholder,
    "aria-describedby": hint === null ? undefined : hintId,
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={fieldId}>{label}</Label>
        {hint === null ? null : (
          <p id={hintId} className="text-muted-foreground text-xs text-pretty">
            {hint}
          </p>
        )}
      </div>
      <InputGroup>
        {rows === 1 ? (
          <InputGroupInput
            {...controlProps}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <InputGroupTextarea
            {...controlProps}
            rows={rows}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        <InputGroupAddon align={rows === 1 ? "inline-end" : "block-end"}>
          <InputGroupText className="ml-auto font-mono text-xs tabular-nums">
            {value.length}/{maxLength}
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
