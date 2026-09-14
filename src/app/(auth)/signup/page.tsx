import type { Metadata } from "next";
import { AuthForm } from "@/app/(auth)/components/auth-form";
import { SignupPreviewPane } from "@/app/(auth)/components/signup-preview-pane";
import { AuthAudience, AuthFlowMode } from "@/lib/enums/auth";
import { resolveAuthAudience } from "@/lib/helpers/auth/resolve-auth-audience";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveAuthDestinations } from "@/lib/helpers/auth/resolve-auth-destinations";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { redirectSignedInUser } from "@/server/auth";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignupPageProps = {
  searchParams: Promise<{ callbackURL?: string; error?: string; as?: string }>;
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
  const { callbackURL, error, as } = await searchParams;
  const callbackPath = resolveSafeCallbackPath(callbackURL);
  const audience = resolveAuthAudience(as) ?? AuthAudience.Candidate;

  // A signed-in reader is a returning account: the callback if one was given,
  // otherwise the chosen side's home.
  await redirectSignedInUser({
    callbackURL: resolveAuthDestinations({ callbackPath, audience })
      .returningPath,
  });

  return (
    <EntryFrame aside={<SignupPreviewPane />}>
      <AuthForm
        routeMode={AuthFlowMode.SignUp}
        callbackPath={callbackPath}
        callbackError={resolveAuthCallbackError({
          rawErrorCode: error,
          routeMode: AuthFlowMode.SignUp,
        })}
        initialAudience={audience}
      />
    </EntryFrame>
  );
}
