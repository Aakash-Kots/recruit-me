"use client";

import { useCallback, useState, useReducer } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AuthModeChoice } from "@/app/(auth)/components/auth-mode-choice";
import { AuthTerminalFlow } from "@/app/(auth)/components/auth-terminal-flow";
import { AuthTerminalWelcome } from "@/app/(auth)/components/auth-terminal-welcome";
import { useTypewriter } from "@/hooks/use-typewriter";
import {
  AUTH_TERMINAL_EXIT_SECONDS,
  AUTH_TERMINAL_TYPING_DELAY_MS,
  AUTH_TERMINAL_WELCOME_TEXT,
} from "@/lib/constants/auth-terminal";
import { AuthFormStatus, AuthTerminalMode } from "@/lib/enums/auth";
import {
  AuthTerminalDispatchKind,
  AuthTerminalPhase,
  AuthTerminalStep,
  AuthTerminalStepOutcomeKind,
} from "@/lib/enums/auth-terminal";
import { reduceAuthTerminal } from "@/lib/helpers/auth/reduce-auth-terminal";
import { resolveAuthTerminalStep } from "@/lib/helpers/auth/resolve-auth-terminal-step";
import type { AuthCallbackError, AuthFormState } from "@/lib/types/auth";
import type { AuthTerminalState } from "@/lib/types/auth-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalProps = {
  /** Which page this is; the only thing an OAuth failure returns to. */
  routeMode: AuthTerminalMode;
  /** Non-null on /signup, so the deep link skips the mode buttons. */
  initialMode: AuthTerminalMode | null;
  /** Safe destination the terminal resumes to after a successful sign-in. */
  callbackPath: string;
  /** Copy and resume flow carried back on a failed OAuth or dead sign-in link. */
  callbackError: AuthCallbackError | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Seed the reducer from the route and from how the reader arrived on it. */
function toInitialState({
  initialMode,
  callbackError,
}: AuthTerminalProps): AuthTerminalState {
  // A failed OAuth round trip or a dead sign-in link already cost this reader a
  // redirect. Making them watch the greeting type out and pick a flow again
  // before they can retry spends their patience in the one place we have none
  // left to spend.
  const hasReturnedWithError = callbackError !== null;

  return {
    phase: hasReturnedWithError
      ? AuthTerminalPhase.Prompting
      : AuthTerminalPhase.Booting,
    mode: hasReturnedWithError ? callbackError.resumeMode : initialMode,
    revealedStepCount: hasReturnedWithError ? 1 : 0,
    fieldError: null,
    isCallbackErrorVisible: hasReturnedWithError,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The whole auth surface: a greeting, a choice of flow, and one credential form. */
export function AuthTerminal(props: AuthTerminalProps) {
  const { routeMode, callbackPath, callbackError } = props;

  const prefersReducedMotion = useReducedMotion();
  const [state, dispatch] = useReducer(
    reduceAuthTerminal,
    props,
    toInitialState,
  );
  // An email, not a password, carried across a flow switch; kept out of the
  // URL and out of the reducer.
  const [carriedEmail, setCarriedEmail] = useState<string | null>(null);

  const handleFinishWelcome = useCallback(
    () => dispatch({ kind: AuthTerminalDispatchKind.FinishWelcome }),
    [],
  );

  const { visibleText, isTyping, skip } = useTypewriter({
    text: AUTH_TERMINAL_WELCOME_TEXT,
    characterDelayMs: AUTH_TERMINAL_TYPING_DELAY_MS,
    isEnabled: callbackError === null,
    onFinished: handleFinishWelcome,
  });

  const handleChooseMode = useCallback(
    (mode: AuthTerminalMode) =>
      dispatch({ kind: AuthTerminalDispatchKind.ChooseMode, mode }),
    [],
  );

  const handleSwitchMode = useCallback(
    (mode: AuthTerminalMode) =>
      dispatch({ kind: AuthTerminalDispatchKind.SwitchMode, mode }),
    [],
  );

  function handleOfferSignUp(email: string) {
    setCarriedEmail(email);
    dispatch({
      kind: AuthTerminalDispatchKind.SwitchMode,
      mode: AuthTerminalMode.SignUp,
    });
  }

  /** Validate one answered field, reporting whether the flow moved on. */
  function handleAdvanceStep(
    step: AuthTerminalStep,
    rawValue: string,
  ): boolean {
    if (state.mode === null) return false;

    const outcome = resolveAuthTerminalStep({
      mode: state.mode,
      step,
      rawValue,
    });
    dispatch({ kind: AuthTerminalDispatchKind.Step, step, outcome });

    return outcome.kind !== AuthTerminalStepOutcomeKind.Invalid;
  }

  // Opacity is not transform-based, so a MotionConfig would not suppress this
  // for a reader who asked for less motion. Zeroing the duration does.
  const exitTransition = {
    duration: prefersReducedMotion ? 0 : AUTH_TERMINAL_EXIT_SECONDS,
    ease: "easeOut",
  } as const;

  const initialFormState: AuthFormState =
    state.isCallbackErrorVisible && callbackError !== null
      ? { status: AuthFormStatus.Error, message: callbackError.message }
      : { status: AuthFormStatus.Idle };

  return (
    // text-base rather than the search terminal's text-sm: this is the first
    // surface of the visit, and at 16px iOS Safari also stops zooming the page
    // when a field takes focus.
    <div className="flex flex-col gap-6 font-mono text-base">
      <AuthTerminalWelcome
        visibleText={visibleText}
        isTyping={isTyping}
        onSkip={skip}
      />

      {/* mode="wait" so the two never overlap: whatever is leaving finishes
          before its replacement starts, which is what makes back read as a
          reversal rather than as two things happening at once. */}
      <AnimatePresence mode="wait" initial={false}>
        {state.phase === AuthTerminalPhase.Prompting && state.mode !== null ? (
          // No entrance here: the reveals inside stagger their own arrival, and
          // a second fade over the top of them would only muddy it.
          <motion.div
            key="flow"
            exit={{ opacity: 0, y: -6 }}
            transition={exitTransition}
          >
            <AuthTerminalFlow
              mode={state.mode}
              routeMode={routeMode}
              revealedStepCount={state.revealedStepCount}
              fieldError={state.fieldError}
              callbackPath={callbackPath}
              initialFormState={initialFormState}
              carriedEmail={carriedEmail}
              onAdvance={handleAdvanceStep}
              onGoBack={() => dispatch({ kind: AuthTerminalDispatchKind.Back })}
              onSwitchMode={handleSwitchMode}
              onOfferSignUp={handleOfferSignUp}
            />
          </motion.div>
        ) : null}

        {/* Only ever the entry point for /login, which is the one route that
            arrives without knowing which flow the reader wants. */}
        {state.mode === null ? (
          // Entrance defined here, unlike the flow: coming back to the choice
          // remounts these buttons, and AnimatePresence's initial={false} keeps
          // it from firing on the first paint, where the fade below owns it.
          <motion.div
            key="choice"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={exitTransition}
          >
            <AuthModeChoice
              isRevealed={state.phase === AuthTerminalPhase.Choosing}
              onChooseMode={handleChooseMode}
              onSkipWelcome={skip}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
