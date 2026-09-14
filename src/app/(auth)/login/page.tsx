import type { Metadata } from "next";
import { AuthForm } from "@/app/(auth)/components/auth-form";
import { AuthAudience, AuthFlowMode } from "@/lib/enums/auth";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { redirectSignedInUser } from "@/server/auth";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoginPageProps = {
  searchParams: Promise<{ callbackURL?: string; error?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Sign in · recruit-me",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Sign-in route. Guest-only; bounces a signed-in reader to their destination. */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { callbackURL, error } = await searchParams;
  await redirectSignedInUser({ callbackURL });

  return (
    <EntryFrame>
      <AuthForm
        routeMode={AuthFlowMode.SignIn}
        callbackPath={resolveSafeCallbackPath(callbackURL)}
        callbackError={resolveAuthCallbackError({
          rawErrorCode: error,
          routeMode: AuthFlowMode.SignIn,
        })}
        initialAudience={AuthAudience.Candidate}
      />
    </EntryFrame>
  );
}
