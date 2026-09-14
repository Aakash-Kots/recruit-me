"use client";

import type { Ref } from "react";
import {
  AUTH_FORM_FIELD_AUTOCOMPLETE,
  AUTH_FORM_FIELD_INPUT_TYPES,
  AUTH_FORM_FIELD_PLACEHOLDERS,
} from "@/lib/constants/auth-form";
import type { AuthFlowMode } from "@/lib/enums/auth";
import { AuthFormFieldName } from "@/lib/enums/auth-form";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Controlled for the email, whose draft decides whether the unknown-email
// offer still applies; uncontrolled for the rest, so no password enters state.
type AuthFormFieldValueProps =
  | { isControlled: true; value: string }
  | { isControlled: false };

type AuthFormFieldProps = AuthFormFieldValueProps & {
  mode: AuthFlowMode;
  field: AuthFormFieldName;
  label: string;
  /** Muted guidance beside the label, read out with the input. */
  hint: string | null;
  errorMessage: string | null;
  isDisabled: boolean;
  isAutoFocused: boolean;
  inputRef: Ref<HTMLInputElement> | undefined;
  onValueChange: (field: AuthFormFieldName, value: string) => void;
  onValueBlur: (field: AuthFormFieldName, value: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One labelled input with its inline error underneath. */
export function AuthFormField(props: AuthFormFieldProps) {
  const {
    mode,
    field,
    label,
    hint,
    errorMessage,
    isDisabled,
    isAutoFocused,
    inputRef,
    onValueChange,
    onValueBlur,
  } = props;
  const inputId = `auth-form-${field}`;
  const hintId = `auth-form-${field}-hint`;
  const errorId = `auth-form-${field}-error`;
  const describedByIds = [
    hint === null ? null : hintId,
    errorMessage === null ? null : errorId,
  ].filter((id) => id !== null);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <Label htmlFor={inputId}>{label}</Label>
        {hint === null ? null : (
          <span id={hintId} className="text-muted-foreground text-xs">
            {hint}
          </span>
        )}
      </div>
      <Input
        ref={inputRef}
        id={inputId}
        name={field}
        type={AUTH_FORM_FIELD_INPUT_TYPES[field]}
        autoComplete={AUTH_FORM_FIELD_AUTOCOMPLETE[mode][field]}
        autoCapitalize={field === AuthFormFieldName.Name ? "words" : "none"}
        autoCorrect="off"
        spellCheck={false}
        placeholder={AUTH_FORM_FIELD_PLACEHOLDERS[field]}
        disabled={isDisabled}
        autoFocus={isAutoFocused}
        {...(props.isControlled ? { value: props.value } : {})}
        aria-invalid={errorMessage !== null}
        aria-describedby={
          describedByIds.length === 0 ? undefined : describedByIds.join(" ")
        }
        onChange={(event) => onValueChange(field, event.currentTarget.value)}
        onBlur={(event) => onValueBlur(field, event.currentTarget.value)}
        className="bg-background h-9 text-base md:text-sm"
      />
      {errorMessage === null ? null : (
        <p id={errorId} className="text-status-red text-xs">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
