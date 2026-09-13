import { describe, expect, test } from "vitest";
import { AuthTerminalMode } from "@/lib/enums/auth";
import {
  AuthTerminalStep,
  AuthTerminalStepOutcomeKind,
} from "@/lib/enums/auth-terminal";
import { resolveAuthTerminalStep } from "@/lib/helpers/auth/resolve-auth-terminal-step";

describe("resolveAuthTerminalStep", () => {
  test("rejects a malformed email with the schema's own message", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignIn,
      step: AuthTerminalStep.Email,
      rawValue: "nope",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Invalid,
      message: "Enter a valid email address",
    });
  });

  test("advances from a valid email to the password step", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignIn,
      step: AuthTerminalStep.Email,
      rawValue: "ada@lovelace.dev",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Advanced,
      nextStep: AuthTerminalStep.Password,
    });
  });

  // The whole reason the schema lookup is keyed by mode: signInSchema is min(1),
  // so an account created before the eight-character rule can still sign in.
  test("accepts a short password when signing in", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignIn,
      step: AuthTerminalStep.Password,
      rawValue: "old",
    });

    expect(outcome).toEqual({ kind: AuthTerminalStepOutcomeKind.Ready });
  });

  test("rejects a short password when signing up", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignUp,
      step: AuthTerminalStep.Password,
      rawValue: "sevench",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Invalid,
      message: "Use at least 8 characters",
    });
  });

  test("rejects a whitespace-only name", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignUp,
      step: AuthTerminalStep.Name,
      rawValue: "   ",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Invalid,
      message: "Enter your name",
    });
  });

  test("advances from the sign-up name step to the email step", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignUp,
      step: AuthTerminalStep.Name,
      rawValue: "Ada Lovelace",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Advanced,
      nextStep: AuthTerminalStep.Email,
    });
  });

  test("reports the last step of each flow as ready rather than advanced", () => {
    expect(
      resolveAuthTerminalStep({
        mode: AuthTerminalMode.SignUp,
        step: AuthTerminalStep.Password,
        rawValue: "correct-horse-battery",
      }),
    ).toEqual({ kind: AuthTerminalStepOutcomeKind.Ready });

    expect(
      resolveAuthTerminalStep({
        mode: AuthTerminalMode.SignIn,
        step: AuthTerminalStep.Password,
        rawValue: "correct-horse-battery",
      }),
    ).toEqual({ kind: AuthTerminalStepOutcomeKind.Ready });
  });

  // The sign-in-link flow has only one step, so a valid email is ready to
  // submit rather than advancing to a field that does not exist.
  test("a valid email is ready to submit on the sign-in-link flow", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignInLink,
      step: AuthTerminalStep.Email,
      rawValue: "ada@lovelace.dev",
    });

    expect(outcome).toEqual({ kind: AuthTerminalStepOutcomeKind.Ready });
  });

  test("rejects a malformed email on the sign-in-link flow", () => {
    const outcome = resolveAuthTerminalStep({
      mode: AuthTerminalMode.SignInLink,
      step: AuthTerminalStep.Email,
      rawValue: "nope",
    });

    expect(outcome).toEqual({
      kind: AuthTerminalStepOutcomeKind.Invalid,
      message: "Enter a valid email address",
    });
  });
});
