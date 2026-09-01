import type { ReactNode } from "react";
import Link from "next/link";
import { Warning } from "@phosphor-icons/react/ssr";
import { AUTH_PANEL_COPY } from "@/lib/constants/auth";
import { AuthPanelMode, GithubAuthMode } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { Separator } from "@/shadcn-components/separator";
import { GithubAuthButton } from "@/shared-components/github-auth-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthPanelProps = {
  mode: AuthPanelMode;
  /** Copy carried back on an OAuth redirect, when the round trip failed. */
  callbackErrorMessage: string | null;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AuthPanelDivider() {
  return (
    <div className="relative">
      <Separator />
      <span className="bg-card text-muted-foreground absolute inset-x-0 -top-2 mx-auto w-fit px-2 text-xs">
        or
      </span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Card chrome shared by /login and /signup; the credential form is the child. */
export function AuthPanel({
  mode,
  callbackErrorMessage,
  children,
}: AuthPanelProps) {
  const copy = AUTH_PANEL_COPY[mode];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {callbackErrorMessage ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>{callbackErrorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <GithubAuthButton
          mode={GithubAuthMode.SignIn}
          label={copy.githubLabel}
          callbackUrl={AppRoute.Dashboard}
          newUserCallbackUrl={AppRoute.Dashboard}
          errorCallbackUrl={copy.selfHref}
        />

        <AuthPanelDivider />

        {children}
      </CardContent>

      <CardFooter className="text-muted-foreground justify-center gap-1 text-sm">
        {copy.footerPrompt}
        <Link
          href={copy.footerHref}
          className="text-foreground cursor-pointer font-medium underline-offset-4 hover:underline"
        >
          {copy.footerLinkLabel}
        </Link>
      </CardFooter>
    </Card>
  );
}
