"use client";

import { Fragment, useActionState, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestLoginSignInLink } from "@/app/(auth)/actions";
import { AuthTerminalField } from "@/app/(auth)/components/auth-terminal-field";
import { AuthTerminalReveal } from "@/app/(auth)/components/auth-terminal-reveal";
import { signIn, signUp } from "@/lib/auth-client";
import {
  AUTH_FALLBACK_ERROR_MESSAGE,
  SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE,
  SIGN_IN_LINK_SENT_MESSAGE,
  SIGN_IN_LINK_SIGN_UP_OFFER_LABEL,
} from "@/lib/constants/auth";
import {
  AUTH_TERMINAL_PENDING_LABELS,
  AUTH_TERMINAL_SECURITY_NOTE,
  AUTH_TERMINAL_STEP_INPUT_LABELS,
  AUTH_TERMINAL_STEP_ORDER,
  AUTH_TERMINAL_SUBMIT_LABELS,
} from "@/lib/constants/auth-terminal";
import {
  AuthFormStatus,
  AuthTerminalMode,
  SignInLinkRequestOutcome,
} from "@/lib/enums/auth";
import { AuthTerminalStep } from "@/lib/enums/auth-terminal";
import {
  signInLinkRequestSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/schemas";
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
  /** Safe destination the flow resumes to after a successful sign-in. */
  callbackPath: string;
  /** Seeds the status row: a callback error on arrival, otherwise idle. */
  initialFormState: AuthFormState;
  /** An email carried over from another flow, prefilled once revealed. */
  carriedEmail: string | null;
  onAdvance: (step: AuthTerminalStep, rawValue: string) => boolean;
  onOfferSignUp: (email: string) => void;
};

type AuthFormStatusRowProps = Exclude<
  AuthFormState,
  { status: AuthFormStatus.Idle }
> & {
  onOfferSignUp: (email: string) => void;
};

type AuthFormStatusPresentation = {
  role: "alert" | "status";
  /** Null renders the message alone, without the label column. */
  label: string | null;
  className: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IDLE_FORM_STATE: AuthFormState = { status: AuthFormStatus.Idle };

/** Role, label and colour for each non-idle form status. */
const AUTH_FORM_STATUS_PRESENTATION: Record<
  Exclude<AuthFormStatus, AuthFormStatus.Idle>,
  AuthFormStatusPresentation
> = {
  [AuthFormStatus.Error]: {
    role: "alert",
    label: "error",
    className: "text-destructive",
  },
  [AuthFormStatus.Notice]: {
    role: "status",
    label: "sent",
    className: "text-primary",
  },
  [AuthFormStatus.AccountNotFound]: {
    role: "status",
    label: null,
    className: "text-primary",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fill the one form-level slot the terminal renders, however the call failed. */
function toFormError(message: string | undefined): AuthFormState {
  return {
    status: AuthFormStatus.Error,
    message: message ?? AUTH_FALLBACK_ERROR_MESSAGE,
  };
}

// Branched per flow rather than parsed once into a union: the three calls
// declare different bodies, and only a branch gives each one the exact shape it
// asks for without a cast.
/** Validate the whole form and hand it to Better Auth, reporting any refusal or notice. */
async function requestSession(
  mode: AuthTerminalMode,
  formData: FormData,
  callbackPath: string,
): Promise<AuthFormState> {
  const email = formData.get(AuthTerminalStep.Email);
  const password = formData.get(AuthTerminalStep.Password);

  if (mode === AuthTerminalMode.SignInLink) {
    const parsed = signInLinkRequestSchema.safeParse({ email, callbackPath });
    if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

    const result = await requestLoginSignInLink(parsed.data);
    if (!result.ok) return toFormError(result.error.message);

    return result.data === SignInLinkRequestOutcome.Sent
      ? { status: AuthFormStatus.Notice, message: SIGN_IN_LINK_SENT_MESSAGE }
      : {
          status: AuthFormStatus.AccountNotFound,
          message: SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE,
          email: parsed.data.email,
        };
  }

  if (mode === AuthTerminalMode.SignIn) {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

    const { error } = await signIn.email(parsed.data);
    return error ? toFormError(error.message) : IDLE_FORM_STATE;
  }

  const parsed = signUpSchema.safeParse({
    name: formData.get(AuthTerminalStep.Name),
    email,
    password,
  });
  if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

  const { error } = await signUp.email(parsed.data);
  return error ? toFormError(error.message) : IDLE_FORM_STATE;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A live region per status: an error interrupts, a notice or an account
// lookup result waits its turn.
/** The label|message row shown below a form, plus a sign-up offer when the email is unknown. */
function AuthFormStatusRow(props: AuthFormStatusRowProps) {
  const { role, label, className } =
    AUTH_FORM_STATUS_PRESENTATION[props.status];

  const message = (
    <span className="text-pretty">
      {props.message}
      {props.status === AuthFormStatus.AccountNotFound ? (
        <>
          {" "}
          <button
            type="button"
            onClick={() => props.onOfferSignUp(props.email)}
            className="text-muted-foreground hover:text-foreground cursor-pointer underline decoration-dotted underline-offset-4 transition-colors"
          >
            {SIGN_IN_LINK_SIGN_UP_OFFER_LABEL}
          </button>
        </>
      ) : null}
    </span>
  );

  if (label === null) return <div role={role}>{message}</div>;

  return (
    <div
      role={role}
      className="grid grid-cols-[minmax(0,8ch)_minmax(0,1fr)] gap-x-[1ch]"
    >
      <span className={className}>{label}</span>
      {message}
    </div>
  );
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
  callbackPath,
  initialFormState,
  carriedEmail,
  onAdvance,
  onOfferSignUp,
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
      const result = await requestSession(mode, formData, callbackPath).catch(
        () => toFormError(undefined),
      );
      // A notice or an unknown-email result means the flow stays on the page;
      // only Idle means a session actually opened.
      if (result.status !== AuthFormStatus.Idle) return result;

      // Sign-up auto-signs in, so either way the cookie is already set; the
      // router still holds the signed-out RSC tree and has to refetch.
      router.replace(callbackPath);
      router.refresh();
      return IDLE_FORM_STATE;
    },
    initialFormState,
  );

  // Only the email is mirrored, never the password: it decides whether the
  // unknown-email result still describes what is in the field.
  const [emailDraft, setEmailDraft] = useState("");

  function handleFormChange(event: FormEvent<HTMLFormElement>) {
    const changedField = event.target;
    if (
      changedField instanceof HTMLInputElement &&
      changedField.name === AuthTerminalStep.Email
    ) {
      setEmailDraft(changedField.value);
    }
  }

  const order = AUTH_TERMINAL_STEP_ORDER[mode];
  const revealedSteps = order.slice(0, revealedStepCount);
  const activeStep = revealedSteps[revealedSteps.length - 1];
  const isFlowRevealed = revealedStepCount >= order.length;
  // Sending a link is no option for the email that was just refused; editing
  // the field makes it one again, so the refusal and its offer step aside.
  const isAccountNotFoundCurrent =
    formState.status === AuthFormStatus.AccountNotFound &&
    emailDraft.trim() === formState.email;
  const visibleFormState =
    formState.status === AuthFormStatus.AccountNotFound &&
    !isAccountNotFoundCurrent
      ? IDLE_FORM_STATE
      : formState;

  return (
    <form
      action={submitCredentials}
      onChange={handleFormChange}
      className="flex flex-col gap-3"
    >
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
            defaultValue={
              step === AuthTerminalStep.Email
                ? (carriedEmail ?? undefined)
                : undefined
            }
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

      {/* Held back until the last field of every flow, so this arrives with it. */}
      {isFlowRevealed ? (
        <AuthTerminalReveal ordinal={1}>
          <p className="text-muted-foreground text-xs text-pretty italic">
            {AUTH_TERMINAL_SECURITY_NOTE[mode]}
          </p>
        </AuthTerminalReveal>
      ) : null}

      {visibleFormState.status === AuthFormStatus.Idle ? null : (
        <AuthFormStatusRow
          {...visibleFormState}
          onOfferSignUp={onOfferSignUp}
        />
      )}

      {/* Held back until the last field is on screen, so the only way to submit
          a half-answered flow is not the most obvious control on the page. */}
      {isFlowRevealed && !isAccountNotFoundCurrent ? (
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
