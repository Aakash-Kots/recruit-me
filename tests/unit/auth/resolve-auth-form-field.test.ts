import { describe, expect, test } from "vitest";
import { AuthFlowMode } from "@/lib/enums/auth";
import {
  AuthFormFieldName,
  AuthFormFieldOutcomeKind,
} from "@/lib/enums/auth-form";
import { resolveAuthFormField } from "@/lib/helpers/auth/resolve-auth-form-field";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAuthFormField", () => {
  test("rejects a malformed email with the schema's own message", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignIn,
        field: AuthFormFieldName.Email,
        rawValue: "not-an-email",
      }),
    ).toEqual({
      kind: AuthFormFieldOutcomeKind.Invalid,
      message: "Enter a valid email address",
    });
  });

  test("rejects an empty password when signing in", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignIn,
        field: AuthFormFieldName.Password,
        rawValue: "",
      }),
    ).toEqual({
      kind: AuthFormFieldOutcomeKind.Invalid,
      message: "Enter your password",
    });
  });

  // The whole reason the schema lookup is keyed by mode: signInSchema is min(1),
  // so an account created before the eight-character rule can still sign in.
  test("accepts a short password when signing in", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignIn,
        field: AuthFormFieldName.Password,
        rawValue: "old",
      }),
    ).toEqual({ kind: AuthFormFieldOutcomeKind.Valid });
  });

  test("rejects a short password when signing up", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignUp,
        field: AuthFormFieldName.Password,
        rawValue: "sevench",
      }),
    ).toEqual({
      kind: AuthFormFieldOutcomeKind.Invalid,
      message: "Use at least 8 characters",
    });
  });

  test("rejects a whitespace-only name", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignUp,
        field: AuthFormFieldName.Name,
        rawValue: "   ",
      }),
    ).toEqual({
      kind: AuthFormFieldOutcomeKind.Invalid,
      message: "Enter your name",
    });
  });

  test("accepts a valid value in every flow", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignUp,
        field: AuthFormFieldName.Name,
        rawValue: "Ada Lovelace",
      }),
    ).toEqual({ kind: AuthFormFieldOutcomeKind.Valid });

    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignIn,
        field: AuthFormFieldName.Email,
        rawValue: "ada@lovelace.dev",
      }),
    ).toEqual({ kind: AuthFormFieldOutcomeKind.Valid });
  });

  // The sign-in-link schema trims before checking, so a pasted address with a
  // trailing space is not refused.
  test("accepts a padded email on the sign-in-link flow", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignInLink,
        field: AuthFormFieldName.Email,
        rawValue: " ada@lovelace.dev ",
      }),
    ).toEqual({ kind: AuthFormFieldOutcomeKind.Valid });
  });

  test("rejects a malformed email on the sign-in-link flow", () => {
    expect(
      resolveAuthFormField({
        mode: AuthFlowMode.SignInLink,
        field: AuthFormFieldName.Email,
        rawValue: "nope",
      }),
    ).toEqual({
      kind: AuthFormFieldOutcomeKind.Invalid,
      message: "Enter a valid email address",
    });
  });
});
