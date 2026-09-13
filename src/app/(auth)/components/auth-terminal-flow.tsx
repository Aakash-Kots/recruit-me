"use client";

import { AuthTerminalForm } from "@/app/(auth)/components/auth-terminal-form";
import { AuthTerminalReveal } from "@/app/(auth)/components/auth-terminal-reveal";
import {
  AUTH_GITHUB_BUTTON_LABEL,
  AUTH_ROUTE_SELF_HREF,
} from "@/lib/constants/auth";
import { AUTH_TERMINAL_MODE_COMMANDS } from "@/lib/constants/auth-terminal";
import { AuthTerminalMode, GithubAuthMode } from "@/lib/enums/auth";
import type { AuthTerminalStep } from "@/lib/enums/auth-terminal";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import type { AuthFormState } from "@/lib/types/auth";
import type { AuthTerminalFieldError } from "@/lib/types/auth-terminal";
import { GithubAuthButton } from "@/shared-components/github-auth-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalFlowProps = {
  mode: AuthTerminalMode;
  /** The page's own flow, which is where an OAuth failure has to return. */
  routeMode: AuthTerminalMode;
  revealedStepCount: number;
  fieldError: AuthTerminalFieldError | null;
  /** Safe destination the flow resumes to after a successful sign-in. */
  callbackPath: string;
  /** Seeds the form's status row: a callback error on arrival, otherwise idle. */
  initialFormState: AuthFormState;
  /** An email carried over from another flow, prefilled once revealed. */
  carriedEmail: string | null;
  onAdvance: (step: AuthTerminalStep, rawValue: string) => boolean;
  onGoBack: () => void;
  onSwitchMode: (mode: AuthTerminalMode) => void;
  onOfferSignUp: (email: string) => void;
};

type AuthFlowHeaderProps = {
  mode: AuthTerminalMode;
  onGoBack: () => void;
};

type SignInLinkShortcutProps = {
  onSwitchMode: (mode: AuthTerminalMode) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The flow echoed back as the command it would have been, which is both the
// only heading a terminal can carry and the thing that makes a mis-click
// visible: a reader who meant to sign up can see that it says login.
function AuthFlowHeader({ mode, onGoBack }: AuthFlowHeaderProps) {
  return (
    <div className="flex items-baseline justify-between gap-[1ch]">
      <p className="flex gap-[1ch]">
        <span aria-hidden="true" className="text-primary shrink-0 select-none">
          ❯
        </span>
        <span>{AUTH_TERMINAL_MODE_COMMANDS[mode]}</span>
      </p>

      <button
        type="button"
        aria-label="Go back and choose how to continue"
        onClick={onGoBack}
        className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer text-sm underline decoration-dotted underline-offset-4 transition-colors"
      >
        back
      </button>
    </div>
  );
}

// Offered from inside the password flow rather than only on the choice screen,
// since a reader who has already started typing a password is the one most
// likely to realise they don't remember it.
/** A text-link shortcut out of the password flow, into the sign-in-link one. */
function SignInLinkShortcut({ onSwitchMode }: SignInLinkShortcutProps) {
  return (
    <button
      type="button"
      onClick={() => onSwitchMode(AuthTerminalMode.SignInLink)}
      className="text-muted-foreground hover:text-foreground cursor-pointer self-start text-sm underline decoration-dotted underline-offset-4 transition-colors"
    >
      email me a sign-in link instead
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One running flow: what it is, the GitHub shortcut past it, and the form. */
export function AuthTerminalFlow({
  mode,
  routeMode,
  revealedStepCount,
  fieldError,
  callbackPath,
  initialFormState,
  carriedEmail,
  onAdvance,
  onGoBack,
  onSwitchMode,
  onOfferSignUp,
}: AuthTerminalFlowProps) {
  return (
    <div className="flex flex-col gap-4">
      <AuthTerminalReveal ordinal={0}>
        <AuthFlowHeader mode={mode} onGoBack={onGoBack} />
      </AuthTerminalReveal>

      <AuthTerminalReveal ordinal={1}>
        <GithubAuthButton
          mode={GithubAuthMode.SignIn}
          label={AUTH_GITHUB_BUTTON_LABEL}
          callbackUrl={callbackPath}
          newUserCallbackUrl={callbackPath}
          errorCallbackUrl={buildAuthRouteHref({
            route: AUTH_ROUTE_SELF_HREF[routeMode],
            callbackPath,
          })}
        />
      </AuthTerminalReveal>

      <AuthTerminalReveal ordinal={2}>
        <p aria-hidden="true" className="text-muted-foreground text-center">
          or
        </p>
      </AuthTerminalReveal>

      <AuthTerminalReveal ordinal={3}>
        {/* Keyed by flow, so abandoning one discards its refusal along with its
            answers rather than carrying the message into the next. */}
        <AuthTerminalForm
          key={mode}
          mode={mode}
          revealedStepCount={revealedStepCount}
          fieldError={fieldError}
          callbackPath={callbackPath}
          initialFormState={initialFormState}
          carriedEmail={carriedEmail}
          onAdvance={onAdvance}
          onOfferSignUp={onOfferSignUp}
        />
      </AuthTerminalReveal>

      {mode === AuthTerminalMode.SignIn ? (
        <AuthTerminalReveal ordinal={4}>
          <SignInLinkShortcut onSwitchMode={onSwitchMode} />
        </AuthTerminalReveal>
      ) : null}
    </div>
  );
}
