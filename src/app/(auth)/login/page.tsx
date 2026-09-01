import type { Metadata } from "next";
import { AuthPanel } from "@/app/(auth)/components/auth-panel";
import { SignInForm } from "@/app/(auth)/components/sign-in-form";
import { AuthPanelMode } from "@/lib/enums/auth";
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
    <AuthPanel
      mode={AuthPanelMode.SignIn}
      callbackErrorMessage={resolveOAuthErrorMessage(error)}
    >
      <SignInForm />
    </AuthPanel>
  );
}
