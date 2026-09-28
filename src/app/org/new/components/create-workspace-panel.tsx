import { CreateWorkspaceStep } from "@/app/org/new/components/create-workspace-step";
import { requireUser } from "@/server/auth";
import { OnboardingFrame } from "@/shared-components/onboarding-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access and frames the create-workspace step full screen. */
export async function CreateWorkspacePanel() {
  await requireUser();

  return (
    <OnboardingFrame>
      <CreateWorkspaceStep />
    </OnboardingFrame>
  );
}
