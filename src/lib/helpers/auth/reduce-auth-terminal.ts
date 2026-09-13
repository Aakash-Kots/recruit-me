import { AUTH_TERMINAL_STEP_ORDER } from "@/lib/constants/auth-terminal";
import {
  AuthTerminalDispatchKind,
  AuthTerminalPhase,
  AuthTerminalStepOutcomeKind,
} from "@/lib/enums/auth-terminal";
import type {
  AuthTerminalDispatch,
  AuthTerminalState,
} from "@/lib/types/auth-terminal";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Advance the auth terminal's choreography. Pure: no values, no async, no ids. */
export function reduceAuthTerminal(
  state: AuthTerminalState,
  dispatch: AuthTerminalDispatch,
): AuthTerminalState {
  switch (dispatch.kind) {
    // Guarded rather than idempotent by accident: useTypewriter fires its
    // callback from inside an effect, which StrictMode invokes twice.
    case AuthTerminalDispatchKind.FinishWelcome: {
      if (state.phase !== AuthTerminalPhase.Booting) return state;

      return state.mode === null
        ? { ...state, phase: AuthTerminalPhase.Choosing }
        : {
            ...state,
            phase: AuthTerminalPhase.Prompting,
            revealedStepCount: 1,
          };
    }

    // Accepted while the greeting is still typing, not only once it finishes:
    // Safari does not focus a button on click, so a reader who clicks through
    // the animation never reaches Choosing first.
    case AuthTerminalDispatchKind.ChooseMode: {
      if (state.phase === AuthTerminalPhase.Prompting) return state;

      return {
        phase: AuthTerminalPhase.Prompting,
        mode: dispatch.mode,
        revealedStepCount: 1,
        fieldError: null,
        isCallbackErrorVisible: false,
      };
    }

    // Unguarded by phase, unlike ChooseMode: this is a reader already inside a
    // flow asking for a different one, not the double-click the choice buttons
    // need protecting from.
    case AuthTerminalDispatchKind.SwitchMode: {
      if (state.phase !== AuthTerminalPhase.Prompting) return state;
      if (state.mode === dispatch.mode) return state;

      return {
        phase: AuthTerminalPhase.Prompting,
        mode: dispatch.mode,
        revealedStepCount: 1,
        fieldError: null,
        isCallbackErrorVisible: false,
      };
    }

    // Back to the choice rather than to the previous field: the mistake this
    // undoes is picking the wrong flow, and there is nothing to return to
    // inside a flow that was never the right one.
    case AuthTerminalDispatchKind.Back: {
      if (state.phase !== AuthTerminalPhase.Prompting) return state;

      return {
        phase: AuthTerminalPhase.Choosing,
        mode: null,
        revealedStepCount: 0,
        fieldError: null,
        isCallbackErrorVisible: false,
      };
    }

    case AuthTerminalDispatchKind.Step: {
      if (state.mode === null) return state;

      if (dispatch.outcome.kind === AuthTerminalStepOutcomeKind.Invalid) {
        // The reveal count is deliberately untouched: correcting an email must
        // not take the password field the reader already filled off the screen.
        return {
          ...state,
          fieldError: {
            step: dispatch.step,
            message: dispatch.outcome.message,
          },
        };
      }

      if (dispatch.outcome.kind === AuthTerminalStepOutcomeKind.Ready) {
        return { ...state, fieldError: null };
      }

      const order = AUTH_TERMINAL_STEP_ORDER[state.mode];
      const nextRevealedStepCount =
        order.indexOf(dispatch.outcome.nextStep) + 1;

      return {
        ...state,
        fieldError: null,
        // Never shrinks, so re-answering an earlier field leaves the later ones
        // standing rather than collapsing the form back to one line.
        revealedStepCount: Math.max(
          state.revealedStepCount,
          nextRevealedStepCount,
        ),
      };
    }
  }
}
