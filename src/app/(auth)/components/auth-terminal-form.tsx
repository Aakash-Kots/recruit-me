"use client";

import { Fragment, useActionState } from "react";
import { useRouter } from "next/navigation";
import { AuthTerminalField } from "@/app/(auth)/components/auth-terminal-field";
import { AuthTerminalReveal } from "@/app/(auth)/components/auth-terminal-reveal";
import { signIn, signUp } from "@/lib/auth-client";
import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import {
  AUTH_TERMINAL_PENDING_LABELS,
  AUTH_TERMINAL_SECURITY_NOTE,
  AUTH_TERMINAL_STEP_INPUT_LABELS,
  AUTH_TERMINAL_STEP_ORDER,
  AUTH_TERMINAL_SUBMIT_LABELS,
} from "@/lib/constants/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { AuthTerminalStep } from "@/lib/enums/auth-terminal";
import { AppRoute } from "@/lib/enums/routes";
import { signInSchema, signUpSchema } from "@/lib/schemas";
import type { AuthFormState } from "@/lib/types/auth";
import type { AuthTerminalFieldError } from "@/lib/types/auth-terminal";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalFormProps = {
  mode: AuthTerminalMode;
  revealedStepCount: number;
  fieldError: AuthTerminalFieldError | null;
  onAdvance: (step: AuthTerminalStep, rawValue: string) => boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INITIAL_FORM_STATE: AuthFormState = { errorMessage: null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fill the one form-level slot the terminal renders, however the call failed. */
function toFormError(message: string | undefined): AuthFormState {
  return { errorMessage: message ?? AUTH_FALLBACK_ERROR_MESSAGE };
}

// Branched per flow rather than parsed once into a union: the two SDK calls
// declare different bodies, and only a branch gives each one the exact shape it
// asks for without a cast.
/** Validate the whole form and hand it to Better Auth, reporting any refusal. */
async function requestSession(
  mode: AuthTerminalMode,
  formData: FormData,
): Promise<AuthFormState> {
  const email = formData.get(AuthTerminalStep.Email);
  const password = formData.get(AuthTerminalStep.Password);

  if (mode === AuthTerminalMode.SignIn) {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

    const { error } = await signIn.email(parsed.data);
    return error ? toFormError(error.message) : INITIAL_FORM_STATE;
  }

  const parsed = signUpSchema.safeParse({
    name: formData.get(AuthTerminalStep.Name),
    email,
    password,
  });
  if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

  const { error } = await signUp.email(parsed.data);
  return error ? toFormError(error.message) : INITIAL_FORM_STATE;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One form holding every revealed field, not one per step: a password manager
// needs to see a username and a password together before it offers either.
/** The credential form: one prompt row per field the flow has reached. */
export function AuthTerminalForm({
  mode,
  revealedStepCount,
  fieldError,
  onAdvance,
}: AuthTerminalFormProps) {
  const router = useRouter();

  const [formState, submitCredentials, isSubmitting] = useActionState(
    async (
      _previousState: AuthFormState,
      formData: FormData,
    ): Promise<AuthFormState> => {
      // A transport failure rejects rather than answering with an error, and an
      // uncaught rejection here would swap the form for an error boundary while
      // the reader's password is still sitting in it.
      const result = await requestSession(mode, formData).catch(() =>
        toFormError(undefined),
      );
      if (result.errorMessage !== null) return result;

      // Sign-up auto-signs in, so either way the cookie is already set; the
      // router still holds the signed-out RSC tree and has to refetch.
      router.replace(AppRoute.Dashboard);
      router.refresh();
      return INITIAL_FORM_STATE;
    },
    INITIAL_FORM_STATE,
  );

  const order = AUTH_TERMINAL_STEP_ORDER[mode];
  const revealedSteps = order.slice(0, revealedStepCount);
  const activeStep = revealedSteps[revealedSteps.length - 1];
  const isFlowRevealed = revealedStepCount >= order.length;

  return (
    <form action={submitCredentials} className="flex flex-col gap-3">
      {/* Announced once per reveal, rather than re-reading every field. */}
      <div role="status" aria-live="polite" className="sr-only">
        {activeStep === undefined
          ? ""
          : `Step ${revealedStepCount} of ${order.length}. ${AUTH_TERMINAL_STEP_INPUT_LABELS[activeStep]}.`}
      </div>

      {revealedSteps.map((step, index) => {
        const field = (
          <AuthTerminalField
            mode={mode}
            step={step}
            nextStep={order[index + 1] ?? null}
            isActive={step === activeStep}
            errorMessage={fieldError?.step === step ? fieldError.message : null}
            isDisabled={isSubmitting}
            onAdvance={onAdvance}
          />
        );

        // The first field arrives with the form and rides its entrance. Every
        // later one appears mid-flow, so it needs an entrance of its own.
        return (
          <Fragment key={step}>
            {index === 0 ? (
              field
            ) : (
              <AuthTerminalReveal ordinal={0}>{field}</AuthTerminalReveal>
            )}
          </Fragment>
        );
      })}

      {/* The password field is the last of every flow, so this arrives with it. */}
      {isFlowRevealed ? (
        <AuthTerminalReveal ordinal={1}>
          <p className="text-muted-foreground text-xs text-pretty italic">
            {AUTH_TERMINAL_SECURITY_NOTE}
          </p>
        </AuthTerminalReveal>
      ) : null}

      {formState.errorMessage === null ? null : (
        <div
          role="alert"
          className="grid grid-cols-[minmax(0,8ch)_minmax(0,1fr)] gap-x-[1ch]"
        >
          <span className="text-destructive">error</span>
          <span className="text-pretty">{formState.errorMessage}</span>
        </div>
      )}

      {/* Held back until the last field is on screen, so the only way to submit
          a half-answered flow is not the most obvious control on the page. */}
      {isFlowRevealed ? (
        <AuthTerminalReveal ordinal={2}>
          <Button
            type="submit"
            className="w-full cursor-pointer"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? AUTH_TERMINAL_PENDING_LABELS[mode]
              : AUTH_TERMINAL_SUBMIT_LABELS[mode]}
          </Button>
        </AuthTerminalReveal>
      ) : null}
    </form>
  );
}
