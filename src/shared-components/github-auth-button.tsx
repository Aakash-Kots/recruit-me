"use client";

import { useState, useTransition } from "react";
import { CircleNotch, GithubLogo } from "@phosphor-icons/react";
import { authClient } from "@/lib/auth-client";
import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import { AuthProviderId, GithubAuthMode } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A union rather than an optional prop: newUserCallbackURL exists on the
// sign-in body and not on the link body, so Link mode must not accept it.
type GithubAuthButtonProps =
  | {
      /** Opens a session: signs in an existing user, or creates one. */
      mode: GithubAuthMode.SignIn;
      label: string;
      // Already a safe relative path: the auth form resolves it with
      // resolveSafeCallbackPath/buildAuthRouteHref before it reaches here.
      callbackUrl: string;
      newUserCallbackUrl: string;
      errorCallbackUrl: string;
    }
  | {
      /** Attaches GitHub to the session that already exists. */
      mode: GithubAuthMode.Link;
      label: string;
      callbackUrl: AppRoute;
      errorCallbackUrl: AppRoute;
    };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Starts the GitHub OAuth round trip, either to sign in or to link an account. */
export function GithubAuthButton(props: GithubAuthButtonProps) {
  const [isRedirecting, startRedirect] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Better Auth's client sets window.location itself once the POST answers, so
  // success never returns here — only a failure that leaves us on this page.
  function handleStartGithubAuth() {
    setErrorMessage(null);
    startRedirect(async () => {
      const { error } =
        props.mode === GithubAuthMode.SignIn
          ? await authClient.signIn.social({
              provider: AuthProviderId.Github,
              callbackURL: props.callbackUrl,
              newUserCallbackURL: props.newUserCallbackUrl,
              errorCallbackURL: props.errorCallbackUrl,
            })
          : await authClient.linkSocial({
              provider: AuthProviderId.Github,
              callbackURL: props.callbackUrl,
              errorCallbackURL: props.errorCallbackUrl,
            });

      if (error) setErrorMessage(error.message ?? AUTH_FALLBACK_ERROR_MESSAGE);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Inverted on purpose, like GitHub's own sign-in button: it is the
          first option on the page, so it outranks the email form below it. */}
      <Button
        type="button"
        className="bg-foreground text-background hover:bg-foreground/85 h-9.5 w-full cursor-pointer"
        disabled={isRedirecting}
        onClick={handleStartGithubAuth}
      >
        {isRedirecting ? (
          <CircleNotch className="animate-spin" />
        ) : (
          <GithubLogo weight="fill" />
        )}
        {props.label}
      </Button>

      {errorMessage ? (
        <p className="text-destructive text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
