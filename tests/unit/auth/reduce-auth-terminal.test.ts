import { describe, expect, test } from "vitest";
import { AuthTerminalMode } from "@/lib/enums/auth";
import {
  AuthTerminalDispatchKind,
  AuthTerminalPhase,
  AuthTerminalStep,
  AuthTerminalStepOutcomeKind,
} from "@/lib/enums/auth-terminal";
import { reduceAuthTerminal } from "@/lib/helpers/auth/reduce-auth-terminal";
import type { AuthTerminalState } from "@/lib/types/auth-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildState(overrides: Partial<AuthTerminalState>): AuthTerminalState {
  return {
    phase: AuthTerminalPhase.Booting,
    mode: null,
    revealedStepCount: 0,
    fieldError: null,
    isCallbackErrorVisible: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceAuthTerminal", () => {
  test("finishing the welcome with no flow picked offers the choice", () => {
    const state = reduceAuthTerminal(buildState({}), {
      kind: AuthTerminalDispatchKind.FinishWelcome,
    });

    expect(state.phase).toBe(AuthTerminalPhase.Choosing);
    expect(state.mode).toBeNull();
    expect(state.revealedStepCount).toBe(0);
  });

  // useTypewriter fires onFinished from inside an effect, which StrictMode runs
  // twice; a second FinishWelcome must not reopen the mode choice.
  test("finishing the welcome twice changes nothing", () => {
    const once = reduceAuthTerminal(buildState({}), {
      kind: AuthTerminalDispatchKind.FinishWelcome,
    });
    const twice = reduceAuthTerminal(once, {
      kind: AuthTerminalDispatchKind.FinishWelcome,
    });

    expect(twice).toBe(once);
  });

  test("finishing the welcome with a preset flow reveals its first field", () => {
    const state = reduceAuthTerminal(
      buildState({ mode: AuthTerminalMode.SignUp }),
      { kind: AuthTerminalDispatchKind.FinishWelcome },
    );

    expect(state.phase).toBe(AuthTerminalPhase.Prompting);
    expect(state.revealedStepCount).toBe(1);
  });

  test("choosing a flow starts it at its first field", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Choosing,
        fieldError: {
          step: AuthTerminalStep.Email,
          message: "Enter a valid email address",
        },
      }),
      {
        kind: AuthTerminalDispatchKind.ChooseMode,
        mode: AuthTerminalMode.SignIn,
      },
    );

    expect(state).toEqual({
      phase: AuthTerminalPhase.Prompting,
      mode: AuthTerminalMode.SignIn,
      revealedStepCount: 1,
      fieldError: null,
      isCallbackErrorVisible: false,
    });
  });

  // ChooseMode makes no assumption about which flows exist, so a third mode
  // added later needs no change here.
  test("choosing the sign-in-link flow starts it at its one field", () => {
    const state = reduceAuthTerminal(
      buildState({ phase: AuthTerminalPhase.Choosing }),
      {
        kind: AuthTerminalDispatchKind.ChooseMode,
        mode: AuthTerminalMode.SignInLink,
      },
    );

    expect(state).toEqual({
      phase: AuthTerminalPhase.Prompting,
      mode: AuthTerminalMode.SignInLink,
      revealedStepCount: 1,
      fieldError: null,
      isCallbackErrorVisible: false,
    });
  });

  test("choosing a flow clears a visible callback error", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Choosing,
        isCallbackErrorVisible: true,
      }),
      {
        kind: AuthTerminalDispatchKind.ChooseMode,
        mode: AuthTerminalMode.SignIn,
      },
    );

    expect(state.isCallbackErrorVisible).toBe(false);
  });

  // Safari does not focus a button on click, so a reader who clicks through the
  // greeting never passes through Choosing on the way.
  test("choosing a flow while the greeting is still typing starts it", () => {
    const state = reduceAuthTerminal(buildState({}), {
      kind: AuthTerminalDispatchKind.ChooseMode,
      mode: AuthTerminalMode.SignUp,
    });

    expect(state.phase).toBe(AuthTerminalPhase.Prompting);
    expect(state.mode).toBe(AuthTerminalMode.SignUp);
    expect(state.revealedStepCount).toBe(1);
  });

  test("choosing a flow again mid-run is ignored", () => {
    const running = buildState({
      phase: AuthTerminalPhase.Prompting,
      mode: AuthTerminalMode.SignIn,
      revealedStepCount: 2,
    });

    const state = reduceAuthTerminal(running, {
      kind: AuthTerminalDispatchKind.ChooseMode,
      mode: AuthTerminalMode.SignUp,
    });

    expect(state).toBe(running);
  });

  // The regression this reducer exists to prevent: correcting an email must not
  // take the password field the reader already filled off the screen.
  test("a rejected field records the error without hiding later fields", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 2,
      }),
      {
        kind: AuthTerminalDispatchKind.Step,
        step: AuthTerminalStep.Email,
        outcome: {
          kind: AuthTerminalStepOutcomeKind.Invalid,
          message: "Enter a valid email address",
        },
      },
    );

    expect(state.fieldError).toEqual({
      step: AuthTerminalStep.Email,
      message: "Enter a valid email address",
    });
    expect(state.revealedStepCount).toBe(2);
  });

  test("an accepted field clears the error and reveals the next one", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 1,
        fieldError: {
          step: AuthTerminalStep.Email,
          message: "Enter a valid email address",
        },
      }),
      {
        kind: AuthTerminalDispatchKind.Step,
        step: AuthTerminalStep.Email,
        outcome: {
          kind: AuthTerminalStepOutcomeKind.Advanced,
          nextStep: AuthTerminalStep.Password,
        },
      },
    );

    expect(state.fieldError).toBeNull();
    expect(state.revealedStepCount).toBe(2);
  });

  test("re-answering an earlier field does not collapse the revealed ones", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignUp,
        revealedStepCount: 3,
      }),
      {
        kind: AuthTerminalDispatchKind.Step,
        step: AuthTerminalStep.Name,
        outcome: {
          kind: AuthTerminalStepOutcomeKind.Advanced,
          nextStep: AuthTerminalStep.Email,
        },
      },
    );

    expect(state.revealedStepCount).toBe(3);
  });

  test("going back returns to the choice with nothing of the flow left", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 2,
        fieldError: {
          step: AuthTerminalStep.Password,
          message: "Enter your password",
        },
      }),
      { kind: AuthTerminalDispatchKind.Back },
    );

    expect(state).toEqual({
      phase: AuthTerminalPhase.Choosing,
      mode: null,
      revealedStepCount: 0,
      fieldError: null,
      isCallbackErrorVisible: false,
    });
  });

  test("going back before a flow started is ignored", () => {
    const choosing = buildState({ phase: AuthTerminalPhase.Choosing });

    expect(
      reduceAuthTerminal(choosing, { kind: AuthTerminalDispatchKind.Back }),
    ).toBe(choosing);
  });

  test("going back clears a visible callback error", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 1,
        isCallbackErrorVisible: true,
      }),
      { kind: AuthTerminalDispatchKind.Back },
    );

    expect(state.isCallbackErrorVisible).toBe(false);
  });

  // The password flow's "email me a sign-in link instead" shortcut relies on
  // this to jump straight into another flow without visiting the choice screen.
  test("switching mode mid-flow moves to the new flow's first field", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 2,
        fieldError: {
          step: AuthTerminalStep.Password,
          message: "Enter your password",
        },
        isCallbackErrorVisible: true,
      }),
      {
        kind: AuthTerminalDispatchKind.SwitchMode,
        mode: AuthTerminalMode.SignInLink,
      },
    );

    expect(state).toEqual({
      phase: AuthTerminalPhase.Prompting,
      mode: AuthTerminalMode.SignInLink,
      revealedStepCount: 1,
      fieldError: null,
      isCallbackErrorVisible: false,
    });
  });

  test("switching mode outside a running flow is ignored", () => {
    const choosing = buildState({ phase: AuthTerminalPhase.Choosing });

    expect(
      reduceAuthTerminal(choosing, {
        kind: AuthTerminalDispatchKind.SwitchMode,
        mode: AuthTerminalMode.SignInLink,
      }),
    ).toBe(choosing);
  });

  test("switching to the flow already running changes nothing", () => {
    const running = buildState({
      phase: AuthTerminalPhase.Prompting,
      mode: AuthTerminalMode.SignIn,
      revealedStepCount: 2,
    });

    expect(
      reduceAuthTerminal(running, {
        kind: AuthTerminalDispatchKind.SwitchMode,
        mode: AuthTerminalMode.SignIn,
      }),
    ).toBe(running);
  });

  test("the last field clears the error and reveals nothing further", () => {
    const state = reduceAuthTerminal(
      buildState({
        phase: AuthTerminalPhase.Prompting,
        mode: AuthTerminalMode.SignIn,
        revealedStepCount: 2,
        fieldError: {
          step: AuthTerminalStep.Password,
          message: "Enter your password",
        },
      }),
      {
        kind: AuthTerminalDispatchKind.Step,
        step: AuthTerminalStep.Password,
        outcome: { kind: AuthTerminalStepOutcomeKind.Ready },
      },
    );

    expect(state.fieldError).toBeNull();
    expect(state.revealedStepCount).toBe(2);
  });
});
