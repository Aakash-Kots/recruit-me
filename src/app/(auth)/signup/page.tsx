import type { Metadata } from "next";
import { AuthTerminal } from "@/app/(auth)/components/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignupPageProps = {
  searchParams: Promise<{ error?: string }>;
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

/** Sign-up route. Guest-only; the layout bounces signed-in users. */
export default async function SignupPage({ searchParams }: SignupPageProps) {
  const { error } = await searchParams;

  return (
    <AuthTerminal
      routeMode={AuthTerminalMode.SignUp}
      // Every link that lands here already said "sign up", so asking again
      // would be asking a question the reader has answered.
      initialMode={AuthTerminalMode.SignUp}
      callbackErrorMessage={resolveOAuthErrorMessage(error)}
    />
  );
}
