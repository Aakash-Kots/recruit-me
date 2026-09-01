import type { Metadata } from "next";
import { AuthPanel } from "@/app/(auth)/components/auth-panel";
import { SignUpForm } from "@/app/(auth)/components/sign-up-form";
import { AuthPanelMode } from "@/lib/enums/auth";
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
    <AuthPanel
      mode={AuthPanelMode.SignUp}
      callbackErrorMessage={resolveOAuthErrorMessage(error)}
    >
      <SignUpForm />
    </AuthPanel>
  );
}
