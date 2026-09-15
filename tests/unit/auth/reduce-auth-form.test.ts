import { describe, expect, test } from "vitest";
import { AuthFlowMode } from "@/lib/enums/auth";
import {
  AuthFormDispatchKind,
  AuthFormFieldName,
  AuthFormFieldOutcomeKind,
} from "@/lib/enums/auth-form";
import { reduceAuthForm } from "@/lib/helpers/auth/reduce-auth-form";
import type { AuthFlowState } from "@/lib/types/auth-form";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildState(overrides: Partial<AuthFlowState>): AuthFlowState {
  return {
    mode: AuthFlowMode.SignIn,
    fieldError: null,
    isCallbackErrorVisible: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceAuthForm", () => {
  test("switching flow clears the field error and the callback error", () => {
    const state = reduceAuthForm(
      buildState({
        fieldError: { field: AuthFormFieldName.Password, message: "Enter your password" },
        isCallbackErrorVisible: true,
      }),
      { kind: AuthFormDispatchKind.SwitchMode, mode: AuthFlowMode.SignInLink },
    );

    expect(state).toEqual({
      mode: AuthFlowMode.SignInLink,
      fieldError: null,
      isCallbackErrorVisible: false,
    });
  });

  test("switching to the flow already running changes nothing", () => {
    const running = buildState({ isCallbackErrorVisible: true });

    expect(
      reduceAuthForm(running, {
        kind: AuthFormDispatchKind.SwitchMode,
        mode: AuthFlowMode.SignIn,
      }),
    ).toBe(running);
  });

  test("an invalid value sets that field's error", () => {
    const state = reduceAuthForm(buildState({}), {
      kind: AuthFormDispatchKind.ValidateField,
      field: AuthFormFieldName.Email,
      outcome: {
        kind: AuthFormFieldOutcomeKind.Invalid,
        message: "Enter a valid email address",
      },
    });

    expect(state.fieldError).toEqual({
      field: AuthFormFieldName.Email,
      message: "Enter a valid email address",
    });
  });

  test("a valid value clears its own field's error", () => {
    const state = reduceAuthForm(
      buildState({
        fieldError: { field: AuthFormFieldName.Email, message: "Enter a valid email address" },
      }),
      {
        kind: AuthFormDispatchKind.ValidateField,
        field: AuthFormFieldName.Email,
        outcome: { kind: AuthFormFieldOutcomeKind.Valid },
      },
    );

    expect(state.fieldError).toBeNull();
  });

  test("a valid value leaves another field's error standing", () => {
    const withEmailError = buildState({
      fieldError: { field: AuthFormFieldName.Email, message: "Enter a valid email address" },
    });

    expect(
      reduceAuthForm(withEmailError, {
        kind: AuthFormDispatchKind.ValidateField,
        field: AuthFormFieldName.Password,
        outcome: { kind: AuthFormFieldOutcomeKind.Valid },
      }),
    ).toBe(withEmailError);
  });

  test("validating a field keeps the flow and the callback error untouched", () => {
    const state = reduceAuthForm(
      buildState({ mode: AuthFlowMode.SignUp, isCallbackErrorVisible: true }),
      {
        kind: AuthFormDispatchKind.ValidateField,
        field: AuthFormFieldName.Name,
        outcome: { kind: AuthFormFieldOutcomeKind.Invalid, message: "Enter your name" },
      },
    );

    expect(state.mode).toBe(AuthFlowMode.SignUp);
    expect(state.isCallbackErrorVisible).toBe(true);
  });
});
