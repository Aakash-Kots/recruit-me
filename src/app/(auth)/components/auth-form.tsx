"use client";

import { useReducer, useState } from "react";
import Link from "next/link";
import { AuthAudienceToggle } from "@/app/(auth)/components/auth-audience-toggle";
import { AuthFormCard } from "@/app/(auth)/components/auth-form-card";
import { SignupNextSteps } from "@/app/(auth)/components/signup-next-steps";
import { AUTH_ROUTE_SELF_HREF } from "@/lib/constants/auth";
import {
  AUTH_FORM_HEADINGS,
  AUTH_FORM_SIGN_IN_LINK_LABEL,
  AUTH_FORM_SIGN_IN_PROMPT,
  AUTH_FORM_SIGN_UP_AUDIENCE_LINK_JOINER,
  AUTH_FORM_SIGN_UP_AUDIENCE_LINK_LABELS,
  AUTH_FORM_SIGN_UP_LINK_LABEL,
  AUTH_FORM_SIGN_UP_PROMPT,
} from "@/lib/constants/auth-form";
import {
  AUDIENCE_TYPEWRITER_LINES,
  SIGN_IN_TYPEWRITER_LINES,
} from "@/lib/constants/typewriter";
import { AuthAudience, AuthFlowMode, AuthFormStatus } from "@/lib/enums/auth";
import { AuthFormDispatchKind } from "@/lib/enums/auth-form";
import type { AuthFormFieldName } from "@/lib/enums/auth-form";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { buildSignupHref } from "@/lib/helpers/auth/build-signup-href";
import { reduceAuthForm } from "@/lib/helpers/auth/reduce-auth-form";
import type { AuthCallbackError, AuthFormState } from "@/lib/types/auth";
import type {
  AuthFlowState,
  AuthFormFieldOutcome,
} from "@/lib/types/auth-form";
import { Button } from "@/shadcn-components/button";
import { TypewriterLines } from "@/shared-components/typewriter-lines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthFormProps = {
  /** Which page this is; where an OAuth failure returns and the default flow. */
  routeMode: AuthFlowMode;
  /** Safe destination the form resumes to after a successful sign-in. */
  callbackPath: string;
  /** Copy and resume flow carried back on a failed OAuth or dead sign-in link. */
  callbackError: AuthCallbackError | null;
  /** The side preselected when the form signs up. */
  initialAudience: AuthAudience;
};

type AuthFormAudienceLinksProps = {
  callbackPath: string;
};

type AuthFormAltRowProps = {
  mode: AuthFlowMode;
  routeMode: AuthFlowMode;
  callbackPath: string;
  onSwitchMode: (mode: AuthFlowMode) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Seed the flow from the route and from how the reader arrived on it. */
function toInitialState({
  routeMode,
  callbackError,
}: AuthFormProps): AuthFlowState {
  return {
    mode: callbackError?.resumeMode ?? routeMode,
    fieldError: null,
    isCallbackErrorVisible: callbackError !== null,
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** "Find work or start hiring": one link into sign-up per audience, keeping the callback. */
function AuthFormAudienceLinks({ callbackPath }: AuthFormAudienceLinksProps) {
  return (
    <>
      <Button variant="link" className="h-auto p-0" asChild>
        <Link
          href={buildSignupHref({
            callbackPath,
            audience: AuthAudience.Candidate,
          })}
        >
          {AUTH_FORM_SIGN_UP_AUDIENCE_LINK_LABELS[AuthAudience.Candidate]}
        </Link>
      </Button>{" "}
      {AUTH_FORM_SIGN_UP_AUDIENCE_LINK_JOINER}{" "}
      <Button variant="link" className="h-auto p-0" asChild>
        <Link
          href={buildSignupHref({
            callbackPath,
            audience: AuthAudience.Company,
          })}
        >
          {AUTH_FORM_SIGN_UP_AUDIENCE_LINK_LABELS[AuthAudience.Company]}
        </Link>
      </Button>
    </>
  );
}

// In place when the other flow lives on this same route, so a carried email
// survives; a link to the other route otherwise, keeping the callback.
/** The bordered row under the card that leads between signing in and signing up. */
function AuthFormAltRow({
  mode,
  routeMode,
  callbackPath,
  onSwitchMode,
}: AuthFormAltRowProps) {
  const targetMode =
    mode === AuthFlowMode.SignUp ? AuthFlowMode.SignIn : AuthFlowMode.SignUp;
  const targetRoute = AUTH_ROUTE_SELF_HREF[targetMode];
  const isTargetInPlace = targetRoute === AUTH_ROUTE_SELF_HREF[routeMode];
  const linkLabel =
    targetMode === AuthFlowMode.SignUp
      ? AUTH_FORM_SIGN_UP_LINK_LABEL
      : AUTH_FORM_SIGN_IN_LINK_LABEL;

  return (
    <p className="border-border w-full rounded-md border px-4 py-3.5 text-center text-sm">
      {targetMode === AuthFlowMode.SignUp
        ? AUTH_FORM_SIGN_UP_PROMPT
        : AUTH_FORM_SIGN_IN_PROMPT}{" "}
      {targetMode === AuthFlowMode.SignUp && !isTargetInPlace ? (
        <AuthFormAudienceLinks callbackPath={callbackPath} />
      ) : isTargetInPlace ? (
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => onSwitchMode(targetMode)}
        >
          {linkLabel}
        </Button>
      ) : (
        <Button variant="link" className="h-auto p-0" asChild>
          <Link href={buildAuthRouteHref({ route: targetRoute, callbackPath })}>
            {linkLabel}
          </Link>
        </Button>
      )}
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The whole auth column: heading, cycling lines, one flow's card and the way to the other flow. */
export function AuthForm(props: AuthFormProps) {
  const { routeMode, callbackPath, callbackError, initialAudience } = props;

  const [state, dispatch] = useReducer(reduceAuthForm, props, toInitialState);
  // An email, not a password, carried across a flow switch; kept out of the
  // URL and out of the reducer.
  const [carriedEmail, setCarriedEmail] = useState<string | null>(null);
  const [hasSwitchedMode, setHasSwitchedMode] = useState(false);
  const [audience, setAudience] = useState(initialAudience);
  const isSignUp = state.mode === AuthFlowMode.SignUp;

  function handleSwitchMode(mode: AuthFlowMode, email: string | null) {
    setCarriedEmail(email === null || email.trim() === "" ? null : email.trim());
    setHasSwitchedMode(true);
    dispatch({ kind: AuthFormDispatchKind.SwitchMode, mode });
  }

  function handleValidateField(
    field: AuthFormFieldName,
    outcome: AuthFormFieldOutcome,
  ) {
    dispatch({ kind: AuthFormDispatchKind.ValidateField, field, outcome });
  }

  const initialFormState: AuthFormState =
    state.isCallbackErrorVisible && callbackError !== null
      ? { status: AuthFormStatus.Error, message: callbackError.message }
      : { status: AuthFormStatus.Idle };

  return (
    // Marked only while signing up: a frame's side pane reads it to show the
    // chosen audience's preview, and shows none in the other flows.
    <div
      data-audience={isSignUp ? audience : undefined}
      className="flex w-full flex-col items-center gap-4"
    >
      <div className="flex w-full flex-col items-center gap-3 text-center">
        <h1 className="text-[22px] font-semibold tracking-tight">
          {AUTH_FORM_HEADINGS[state.mode]}
        </h1>
        {isSignUp ? (
          <AuthAudienceToggle
            audience={audience}
            onAudienceChange={setAudience}
          />
        ) : null}
        {/* Keyed so a switch of side starts the new lines from the first. */}
        <TypewriterLines
          key={isSignUp ? audience : AuthFlowMode.SignIn}
          lines={
            isSignUp
              ? AUDIENCE_TYPEWRITER_LINES[audience]
              : SIGN_IN_TYPEWRITER_LINES
          }
        />
      </div>

      <div className="border-border bg-muted/50 dark:bg-card w-full rounded-md border p-4.5">
        {/* Keyed by flow, so abandoning one discards its refusal along with its
            answers rather than carrying the message into the next. */}
        <AuthFormCard
          key={state.mode}
          mode={state.mode}
          routeMode={routeMode}
          fieldError={state.fieldError}
          callbackPath={callbackPath}
          audience={audience}
          initialFormState={initialFormState}
          isCallbackErrorVisible={state.isCallbackErrorVisible}
          carriedEmail={carriedEmail}
          isFirstFieldFocused={hasSwitchedMode}
          onValidateField={handleValidateField}
          onSwitchMode={handleSwitchMode}
        />
      </div>

      {isSignUp ? <SignupNextSteps audience={audience} /> : null}

      <AuthFormAltRow
        mode={state.mode}
        routeMode={routeMode}
        callbackPath={callbackPath}
        onSwitchMode={(mode) => handleSwitchMode(mode, null)}
      />
    </div>
  );
}
