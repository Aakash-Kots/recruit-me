import { redirect } from "next/navigation";
import { IntentPicker } from "@/app/welcome/components/intent-picker";
import { OnboardingFrame } from "@/shared-components/onboarding-frame";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { resolveIntentHome } from "@/lib/helpers/onboarding/resolve-intent-home";
import { getOnboardingState, requireUser } from "@/server/auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WelcomePanelProps = {
  rawCallbackPath: string | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every post-auth redirect defaults here, so an account that already answered
// passes straight through to its intent's home.
/** Gates access, then routes by intent or shows the picker. */
export async function WelcomePanel({ rawCallbackPath }: WelcomePanelProps) {
  const user = await requireUser();
  const { primaryIntent } = await getOnboardingState(user.id);
  const callbackPath = resolveSafeCallbackPath(rawCallbackPath);

  if (primaryIntent !== null) {
    redirect(resolveIntentHome({ intent: primaryIntent, callbackPath }));
  }

  return (
    <OnboardingFrame>
      <IntentPicker callbackPath={callbackPath} />
    </OnboardingFrame>
  );
}
