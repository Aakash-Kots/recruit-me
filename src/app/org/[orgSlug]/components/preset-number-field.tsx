"use client";

import { useId, useRef, useState } from "react";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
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

type PresetNumberFieldProps = {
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
/* Component */
// /////////////////////////////////////////////

// A value matching no preset opens as Custom, and Custom stays chosen while the
// typed number happens to match one, so the input never vanishes mid-edit.
/** A labelled row of preset numbers with a Custom choice that opens a number input. */
export function PresetNumberField({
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
}: PresetNumberFieldProps) {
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
