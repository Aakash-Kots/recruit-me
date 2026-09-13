import type { Metadata } from "next";
import { AuthTerminal } from "@/app/(auth)/components/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { redirectSignedInUser } from "@/server/auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignupPageProps = {
  searchParams: Promise<{ callbackURL?: string; error?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Create your account · recruit-me",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Sign-up route. Guest-only; bounces a signed-in reader to their destination. */
export default async function SignupPage({ searchParams }: SignupPageProps) {
  const { callbackURL, error } = await searchParams;
  await redirectSignedInUser({ callbackURL });

  return (
    <AuthTerminal
      routeMode={AuthTerminalMode.SignUp}
      // Every link that lands here already said "sign up", so asking again
      // would be asking a question the reader has answered.
      initialMode={AuthTerminalMode.SignUp}
      callbackPath={resolveSafeCallbackPath(callbackURL)}
      callbackError={resolveAuthCallbackError({
        rawErrorCode: error,
        routeMode: AuthTerminalMode.SignUp,
      })}
    />
  );
}
