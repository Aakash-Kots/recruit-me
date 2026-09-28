"use client";

import {
  startTransition,
  useActionState,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Warning, XCircle } from "@phosphor-icons/react";
import { requestLoginSignInLink } from "@/app/(auth)/actions";
import { AuthFormField } from "@/app/(auth)/components/auth-form-field";
import { SignInLinkSentPanel } from "@/app/(auth)/components/sign-in-link-sent-panel";
import { signIn, signUp } from "@/lib/auth-client";
import {
  AUTH_FALLBACK_ERROR_MESSAGE,
  AUTH_GITHUB_CONTINUE_LABEL,
  AUTH_GITHUB_RETRY_LABEL,
  AUTH_GITHUB_SIGN_UP_LABEL,
  AUTH_ROUTE_SELF_HREF,
  SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE,
  SIGN_IN_LINK_SIGN_UP_OFFER_LABEL,
} from "@/lib/constants/auth";
import {
  AUTH_FORM_DIVIDER_LABELS,
  AUTH_FORM_FIELD_LABELS,
  AUTH_FORM_FIELD_ORDER,
  AUTH_FORM_PASSWORD_HINT,
  AUTH_FORM_PASSWORD_SWITCH_LABEL,
  AUTH_FORM_PENDING_LABELS,
  AUTH_FORM_SIGN_IN_LINK_SWITCH_LABEL,
  AUTH_FORM_SUBMIT_LABELS,
  AUTH_FORM_TRAILING_DIVIDER_LABEL,
  AUTH_FORM_TRY_DIFFERENT_EMAIL_LABEL,
  AUTH_FORM_WORK_EMAIL_LABEL,
} from "@/lib/constants/auth-form";
import {
  AuthAudience,
  AuthFlowMode,
  AuthFormStatus,
  GithubAuthMode,
  SignInLinkRequestOutcome,
} from "@/lib/enums/auth";
import {
  AuthFormFieldName,
  AuthFormFieldOutcomeKind,
} from "@/lib/enums/auth-form";
import { StatusTone } from "@/lib/enums/status";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { buildSignupHref } from "@/lib/helpers/auth/build-signup-href";
import { resolveAuthDestinations } from "@/lib/helpers/auth/resolve-auth-destinations";
import { resolveAuthFormField } from "@/lib/helpers/auth/resolve-auth-form-field";
import {
  signInLinkRequestSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/schemas";
import type { AuthDestinations, AuthFormState } from "@/lib/types/auth";
import type {
  AuthFormFieldError,
  AuthFormFieldOutcome,
} from "@/lib/types/auth-form";
import { AlertBanner } from "@/shared-components/alert-banner";
import { GithubAuthButton } from "@/shared-components/github-auth-button";
import { Button } from "@/shadcn-components/button";
import { Separator } from "@/shadcn-components/separator";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthFormCardProps = {
  mode: AuthFlowMode;
  /** The page's own flow, which is where an OAuth failure has to return. */
  routeMode: AuthFlowMode;
  fieldError: AuthFormFieldError | null;
  /** Safe destination the flow resumes to after a successful sign-in. */
  callbackPath: string;
  /** The side chosen for sign-up; decides where a new account lands and the option order. */
  audience: AuthAudience;
  /** Seeds the status: a callback error on arrival, otherwise idle. */
  initialFormState: AuthFormState;
  isCallbackErrorVisible: boolean;
  /** An email carried over from another flow, prefilled into the field. */
  carriedEmail: string | null;
  /** True after an in-place flow switch, so focus follows the reader into the new form. */
  isFirstFieldFocused: boolean;
  onValidateField: (
    field: AuthFormFieldName,
    outcome: AuthFormFieldOutcome,
  ) => void;
  onSwitchMode: (mode: AuthFlowMode, email: string) => void;
};

type AuthFormGithubButtonProps = {
  mode: AuthFlowMode;
  routeMode: AuthFlowMode;
  callbackPath: string;
  audience: AuthAudience;
  destinations: AuthDestinations;
  /** True when a failed GitHub round trip returned the reader here. */
  isRetry: boolean;
};

type AuthFormDividerProps = {
  label: string;
};

type AccountNotFoundOfferProps = {
  email: string;
  onCreateAccount: (email: string) => void;
  onTryDifferentEmail: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IDLE_FORM_STATE: AuthFormState = { status: AuthFormStatus.Idle };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fill the one form-level slot the card renders, however the call failed. */
function toFormError(message: string | undefined): AuthFormState {
  return {
    status: AuthFormStatus.Error,
    message: message ?? AUTH_FALLBACK_ERROR_MESSAGE,
  };
}

// Branched per flow rather than parsed once into a union, so each of the three
// calls gets the exact body it declares without a cast.
/** Validate the whole form and hand it to Better Auth, reporting any refusal or notice. */
async function requestSession(
  mode: AuthFlowMode,
  formData: FormData,
  callbackPath: string,
): Promise<AuthFormState> {
  const email = formData.get(AuthFormFieldName.Email);
  const password = formData.get(AuthFormFieldName.Password);

  if (mode === AuthFlowMode.SignInLink) {
    const parsed = signInLinkRequestSchema.safeParse({ email, callbackPath });
    if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

    const result = await requestLoginSignInLink(parsed.data);
    if (!result.ok) return toFormError(result.error.message);

    return result.data === SignInLinkRequestOutcome.Sent
      ? { status: AuthFormStatus.Notice, email: parsed.data.email }
      : {
          status: AuthFormStatus.AccountNotFound,
          message: SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE,
          email: parsed.data.email,
        };
  }

  if (mode === AuthFlowMode.SignIn) {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return toFormError(parsed.error.issues[0]?.message);

    const { error } = await signIn.email(parsed.data);
    return error ? toFormError(error.message) : IDLE_FORM_STATE;
  }

  const parsed = signUpSchema.safeParse({
    name: formData.get(AuthFormFieldName.Name),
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

/** The GitHub button for one flow: its label, where each kind of account lands, and where a failure returns. */
function AuthFormGithubButton({
  mode,
  routeMode,
  callbackPath,
  audience,
  destinations,
  isRetry,
}: AuthFormGithubButtonProps) {
  return (
    <GithubAuthButton
      mode={GithubAuthMode.SignIn}
      label={
        isRetry
          ? AUTH_GITHUB_RETRY_LABEL
          : mode === AuthFlowMode.SignUp
            ? AUTH_GITHUB_SIGN_UP_LABEL
            : AUTH_GITHUB_CONTINUE_LABEL
      }
      callbackUrl={destinations.returningPath}
      newUserCallbackUrl={destinations.newUserPath}
      // A failure returns to the page it started on; sign-up also keeps the
      // chosen side, so the reader comes back to the same form.
      errorCallbackUrl={
        routeMode === AuthFlowMode.SignUp
          ? buildSignupHref({ callbackPath, audience })
          : buildAuthRouteHref({
              route: AUTH_ROUTE_SELF_HREF[routeMode],
              callbackPath,
            })
      }
    />
  );
}

/** A hairline rule either side of a short label. */
function AuthFormDivider({ label }: AuthFormDividerProps) {
  return (
    <div className="text-muted-foreground flex items-center gap-2.5 text-xs">
      <Separator className="flex-1" />
      <span className="shrink-0">{label}</span>
      <Separator className="flex-1" />
    </div>
  );
}

/** The amber refusal for an unknown email, with sign-up offered in its place. */
function AccountNotFoundOffer({
  email,
  onCreateAccount,
  onTryDifferentEmail,
}: AccountNotFoundOfferProps) {
  return (
    <div className="flex flex-col gap-3">
      <AlertBanner tone={StatusTone.Amber} icon={Warning}>
        {SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE}
      </AlertBanner>
      <PrimaryCtaButton
        type="button"
        className="h-9.5 w-full"
        onClick={() => onCreateAccount(email)}
      >
        {SIGN_IN_LINK_SIGN_UP_OFFER_LABEL}
      </PrimaryCtaButton>
      <Button
        type="button"
        variant="link"
        className="h-auto self-center p-0"
        onClick={onTryDifferentEmail}
      >
        {AUTH_FORM_TRY_DIFFERENT_EMAIL_LABEL}
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One form holding every field, so a password manager sees the username and
// the password together and fills both.
/** One flow's card: GitHub first, then the email form, its status and its way into the other flow. */
export function AuthFormCard({
  mode,
  routeMode,
  fieldError,
  callbackPath,
  audience,
  initialFormState,
  isCallbackErrorVisible,
  carriedEmail,
  isFirstFieldFocused,
  onValidateField,
  onSwitchMode,
}: AuthFormCardProps) {
  const router = useRouter();
  const isSignUp = mode === AuthFlowMode.SignUp;
  // Sign-up lands by audience unless a callback was asked for; signing in
  // always resumes the callback.
  const destinations: AuthDestinations = isSignUp
    ? resolveAuthDestinations({ callbackPath, audience })
    : { newUserPath: callbackPath, returningPath: callbackPath };
  const emailInputRef = useRef<HTMLInputElement>(null);
  // Set while a press on the submit button is under way: validating the field
  // it blurred would push the button out from under the pointer mid-click.
  const isSubmitPressedRef = useRef(false);

  const [formState, submitCredentials, isSubmitting] = useActionState(
    async (
      _previousState: AuthFormState,
      formData: FormData,
    ): Promise<AuthFormState> => {
      // A transport failure rejects rather than answering with an error, and an
      // uncaught rejection here would swap the form for an error boundary.
      const result = await requestSession(mode, formData, callbackPath).catch(
        () => toFormError(undefined),
      );
      // A notice or an unknown-email result keeps the flow on the page; only
      // Idle means a session actually opened.
      if (result.status !== AuthFormStatus.Idle) return result;

      // Sign-up auto-signs in, so either way the cookie is already set; the
      // router still holds the signed-out RSC tree and has to refetch.
      router.replace(destinations.newUserPath);
      router.refresh();
      return IDLE_FORM_STATE;
    },
    initialFormState,
  );

  // Only the email is mirrored, never the password: it decides whether the
  // unknown-email result still describes what is in the field.
  const [emailDraft, setEmailDraft] = useState(carriedEmail ?? "");

  function validateField(field: AuthFormFieldName, rawValue: string) {
    const outcome = resolveAuthFormField({ mode, field, rawValue });
    onValidateField(field, outcome);
    return outcome;
  }

  function handleFieldBlur(field: AuthFormFieldName, value: string) {
    // An empty field left behind is not yet a mistake; submitting catches it.
    if (value === "" || isSubmitPressedRef.current) return;
    validateField(field, value);
  }

  function handleFieldChange(field: AuthFormFieldName, value: string) {
    if (field === AuthFormFieldName.Email) setEmailDraft(value);
    if (fieldError?.field === field) validateField(field, value);
  }

  // Dispatched by hand rather than through the form's action prop: React resets
  // a form after its action settles, which would empty a refused password.
  function handleSubmitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    isSubmitPressedRef.current = false;
    const form = event.currentTarget;
    const invalidField = AUTH_FORM_FIELD_ORDER[mode].find((field) => {
      const input = form.elements.namedItem(field);
      const rawValue = input instanceof HTMLInputElement ? input.value : "";
      return validateField(field, rawValue).kind === AuthFormFieldOutcomeKind.Invalid;
    });

    if (invalidField === undefined) {
      const formData = new FormData(form);
      startTransition(() => submitCredentials(formData));
      return;
    }

    const input = form.elements.namedItem(invalidField);
    if (input instanceof HTMLInputElement) input.focus();
  }

  function handleTryDifferentEmail() {
    setEmailDraft("");
    emailInputRef.current?.focus();
  }

  if (formState.status === AuthFormStatus.Notice) {
    return (
      <SignInLinkSentPanel
        email={formState.email}
        callbackPath={callbackPath}
        onUsePassword={(email) => onSwitchMode(AuthFlowMode.SignIn, email)}
      />
    );
  }

  // Sending a link is no option for the email that was just refused; editing
  // the field makes it one again, so the refusal and its offer step aside.
  const isAccountNotFoundCurrent =
    formState.status === AuthFormStatus.AccountNotFound &&
    emailDraft.trim() === formState.email;
  // A dead sign-in link resumes in link mode; only an OAuth failure resumes
  // elsewhere, and only that one is GitHub's to retry.
  const isGithubRetry =
    isCallbackErrorVisible && mode !== AuthFlowMode.SignInLink;
  // A company signs up with a work email first, so GitHub follows the form.
  const isGithubAfterForm = isSignUp && audience === AuthAudience.Company;

  const githubButton = (
    <AuthFormGithubButton
      mode={mode}
      routeMode={routeMode}
      callbackPath={callbackPath}
      audience={audience}
      destinations={destinations}
      isRetry={isGithubRetry}
    />
  );

  return (
    <div className="flex flex-col gap-3.5">
      {formState.status === AuthFormStatus.Error ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {formState.message}
        </AlertBanner>
      ) : null}

      {/* The form keeps one slot whichever side GitHub sits on, so switching
          audience moves the button without remounting typed-in fields. */}
      {isGithubAfterForm ? null : githubButton}
      {isGithubAfterForm ? null : (
        <AuthFormDivider label={AUTH_FORM_DIVIDER_LABELS[mode]} />
      )}

      <form
        onSubmit={handleSubmitCredentials}
        noValidate
        className="flex flex-col gap-3.5"
      >
        {AUTH_FORM_FIELD_ORDER[mode].map((field, index) => (
          <AuthFormField
            key={field}
            mode={mode}
            field={field}
            label={
              isGithubAfterForm && field === AuthFormFieldName.Email
                ? AUTH_FORM_WORK_EMAIL_LABEL
                : AUTH_FORM_FIELD_LABELS[field]
            }
            hint={
              isSignUp && field === AuthFormFieldName.Password
                ? AUTH_FORM_PASSWORD_HINT
                : null
            }
            {...(field === AuthFormFieldName.Email
              ? { isControlled: true, value: emailDraft }
              : { isControlled: false })}
            inputRef={
              field === AuthFormFieldName.Email ? emailInputRef : undefined
            }
            errorMessage={fieldError?.field === field ? fieldError.message : null}
            isDisabled={isSubmitting}
            isAutoFocused={isFirstFieldFocused && index === 0}
            onValueChange={handleFieldChange}
            onValueBlur={handleFieldBlur}
          />
        ))}

        {isAccountNotFoundCurrent ? (
          <AccountNotFoundOffer
            email={formState.email}
            onCreateAccount={(email) => onSwitchMode(AuthFlowMode.SignUp, email)}
            onTryDifferentEmail={handleTryDifferentEmail}
          />
        ) : (
          <PrimaryCtaButton
            type="submit"
            className="h-9.5 w-full"
            disabled={isSubmitting}
            onPointerDown={() => {
              isSubmitPressedRef.current = true;
            }}
            onPointerLeave={() => {
              isSubmitPressedRef.current = false;
            }}
          >
            {isSubmitting
              ? AUTH_FORM_PENDING_LABELS[mode]
              : AUTH_FORM_SUBMIT_LABELS[mode]}
          </PrimaryCtaButton>
        )}
      </form>

      {isGithubAfterForm ? (
        <AuthFormDivider label={AUTH_FORM_TRAILING_DIVIDER_LABEL} />
      ) : null}
      {isGithubAfterForm ? githubButton : null}

      {isSignUp ? null : (
        <Button
          type="button"
          variant="link"
          className="h-auto self-center p-0"
          onClick={() =>
            mode === AuthFlowMode.SignIn
              ? onSwitchMode(AuthFlowMode.SignInLink, emailDraft)
              : onSwitchMode(AuthFlowMode.SignIn, emailDraft)
          }
        >
          {mode === AuthFlowMode.SignIn
            ? AUTH_FORM_SIGN_IN_LINK_SWITCH_LABEL
            : AUTH_FORM_PASSWORD_SWITCH_LABEL}
        </Button>
      )}
    </div>
  );
}
