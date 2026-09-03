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
import { AppRoute } from "@/lib/enums/routes";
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
  callbackErrorMessage: string | null;
  onAdvance: (step: AuthTerminalStep, rawValue: string) => boolean;
  onGoBack: () => void;
};

type AuthFlowHeaderProps = {
  mode: AuthTerminalMode;
  onGoBack: () => void;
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One running flow: what it is, the GitHub shortcut past it, and the form. */
export function AuthTerminalFlow({
  mode,
  routeMode,
  revealedStepCount,
  fieldError,
  callbackErrorMessage,
  onAdvance,
  onGoBack,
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
          callbackUrl={AppRoute.Dashboard}
          newUserCallbackUrl={AppRoute.Dashboard}
          errorCallbackUrl={AUTH_ROUTE_SELF_HREF[routeMode]}
        />
      </AuthTerminalReveal>

      <AuthTerminalReveal ordinal={2}>
        <p aria-hidden="true" className="text-muted-foreground text-center">
          or
        </p>
      </AuthTerminalReveal>

      {callbackErrorMessage === null ? null : (
        <div
          role="alert"
          className="grid grid-cols-[minmax(0,8ch)_minmax(0,1fr)] gap-x-[1ch]"
        >
          <span className="text-destructive">error</span>
          <span className="text-pretty">{callbackErrorMessage}</span>
        </div>
      )}

      <AuthTerminalReveal ordinal={3}>
        {/* Keyed by flow, so abandoning one discards its refusal along with its
            answers rather than carrying the message into the next. */}
        <AuthTerminalForm
          key={mode}
          mode={mode}
          revealedStepCount={revealedStepCount}
          fieldError={fieldError}
          onAdvance={onAdvance}
        />
      </AuthTerminalReveal>
    </div>
  );
}
