"use client";

import type { KeyboardEvent } from "react";
import {
  AUTH_TERMINAL_STEP_AUTOCOMPLETE,
  AUTH_TERMINAL_STEP_INPUT_LABELS,
  AUTH_TERMINAL_STEP_INPUT_TYPES,
  AUTH_TERMINAL_STEP_LABELS,
  AUTH_TERMINAL_STEP_PLACEHOLDERS,
} from "@/lib/constants/auth-terminal";
import type { AuthTerminalMode } from "@/lib/enums/auth";
import { AuthTerminalStep } from "@/lib/enums/auth-terminal";
import { TerminalCaret } from "@/shared-components/terminal-caret";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalFieldProps = {
  mode: AuthTerminalMode;
  step: AuthTerminalStep;
  /** Null on the flow's last field, where Enter submits rather than advances. */
  nextStep: AuthTerminalStep | null;
  /** The newest field on screen: it takes focus on mount and carries the caret. */
  isActive: boolean;
  errorMessage: string | null;
  isDisabled: boolean;
  /** Prefilled when a value was carried over from another flow. */
  defaultValue: string | undefined;
  /** Returns false when the answer was rejected, so focus stays on this field. */
  onAdvance: (step: AuthTerminalStep, rawValue: string) => boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A real input per field, left standing once revealed: a reader whose sign-in
// was refused has to be able to correct whichever field was wrong, and Better
// Auth deliberately will not say which one that was.
/** One prompt row: the step's label, the glyph, and its input. */
export function AuthTerminalField({
  mode,
  step,
  nextStep,
  isActive,
  errorMessage,
  isDisabled,
  defaultValue,
  onAdvance,
}: AuthTerminalFieldProps) {
  const inputId = `auth-terminal-${step}`;
  const errorId = `auth-terminal-${step}-error`;

  function handleFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || nextStep === null) return;

    event.preventDefault();
    // Captured before the dispatch, because React clears currentTarget once the
    // handler returns and the focus move below outlives it.
    const form = event.currentTarget.form;
    if (!onAdvance(step, event.currentTarget.value)) return;

    // Only finds the next field when it was already on screen, which is the
    // re-answering case. A field revealed by this very keystroke has not
    // committed yet and takes focus through autoFocus instead.
    const nextField = form?.elements.namedItem(nextStep);
    if (nextField instanceof HTMLInputElement) nextField.focus();
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-[1ch]">
        <span
          aria-hidden="true"
          className="text-muted-foreground w-[8ch] shrink-0"
        >
          {AUTH_TERMINAL_STEP_LABELS[step]}
        </span>
        <span aria-hidden="true" className="text-primary shrink-0 select-none">
          ❯
        </span>

        <label htmlFor={inputId} className="sr-only">
          {AUTH_TERMINAL_STEP_INPUT_LABELS[step]}
        </label>
        <input
          id={inputId}
          name={step}
          type={AUTH_TERMINAL_STEP_INPUT_TYPES[step]}
          autoComplete={AUTH_TERMINAL_STEP_AUTOCOMPLETE[mode][step]}
          autoCapitalize={step === AuthTerminalStep.Name ? "words" : "none"}
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={nextStep === null ? "go" : "next"}
          placeholder={AUTH_TERMINAL_STEP_PLACEHOLDERS[step]}
          required
          disabled={isDisabled}
          autoFocus={isActive}
          defaultValue={defaultValue}
          aria-invalid={errorMessage !== null}
          aria-describedby={errorMessage === null ? undefined : errorId}
          onKeyDown={handleFieldKeyDown}
          className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent outline-none"
        />

        {isActive ? <TerminalCaret isBlinking={!isDisabled} /> : null}
      </div>

      {errorMessage === null ? null : (
        <div
          id={errorId}
          role="alert"
          className="grid grid-cols-[minmax(0,8ch)_minmax(0,1fr)] gap-x-[1ch] pl-[1ch]"
        >
          <span className="text-destructive">error</span>
          <span className="text-pretty">{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
