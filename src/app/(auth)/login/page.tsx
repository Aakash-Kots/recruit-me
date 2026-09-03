import type { Metadata } from "next";
import { AuthTerminal } from "@/app/(auth)/components/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoginPageProps = {
  searchParams: Promise<{ error?: string }>;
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

/** Sign-in route. Guest-only; the layout bounces signed-in users. */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { error } = await searchParams;

  return (
    <AuthTerminal
      routeMode={AuthTerminalMode.SignIn}
      // The entry point for both flows, so it opens on the choice rather than
      // presuming which one brought the reader here.
      initialMode={null}
      callbackErrorMessage={resolveOAuthErrorMessage(error)}
    />
  );
}
