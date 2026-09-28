import type { Metadata } from "next";
import { AuthForm } from "@/app/(auth)/components/auth-form";
import { SignupPreviewPane } from "@/app/(auth)/components/signup-preview-pane";
import { AuthFlowMode } from "@/lib/enums/auth";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { redirectSignedInUser } from "@/server/auth";
import { EntryFrame } from "@/shared-components/entry-frame";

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
    <EntryFrame aside={<SignupPreviewPane />}>
      <AuthForm
        routeMode={AuthFlowMode.SignUp}
        callbackPath={resolveSafeCallbackPath(callbackURL)}
        callbackError={resolveAuthCallbackError({
          rawErrorCode: error,
          routeMode: AuthFlowMode.SignUp,
        })}
      />
    </EntryFrame>
  );
}
