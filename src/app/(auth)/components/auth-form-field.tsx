"use client";

import type { Ref } from "react";
import {
  AUTH_FORM_FIELD_AUTOCOMPLETE,
  AUTH_FORM_FIELD_INPUT_TYPES,
  AUTH_FORM_FIELD_LABELS,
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
    errorMessage,
    isDisabled,
    isAutoFocused,
    inputRef,
    onValueChange,
    onValueBlur,
  } = props;
  const inputId = `auth-form-${field}`;
  const errorId = `auth-form-${field}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{AUTH_FORM_FIELD_LABELS[field]}</Label>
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
        aria-describedby={errorMessage === null ? undefined : errorId}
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
