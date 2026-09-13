import type { Metadata } from "next";
import { AuthTerminal } from "@/app/(auth)/components/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { redirectSignedInUser } from "@/server/auth";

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
    <AuthTerminal
      routeMode={AuthTerminalMode.SignIn}
      // The entry point for both flows, so it opens on the choice rather than
      // presuming which one brought the reader here.
      initialMode={null}
      callbackPath={resolveSafeCallbackPath(callbackURL)}
      callbackError={resolveAuthCallbackError({
        rawErrorCode: error,
        routeMode: AuthTerminalMode.SignIn,
      })}
    />
  );
}
