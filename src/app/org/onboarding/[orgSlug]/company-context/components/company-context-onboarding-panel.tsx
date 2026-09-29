import { CompanyContextOnboardingStep } from "@/app/org/onboarding/[orgSlug]/company-context/components/company-context-onboarding-step";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { listCompanyContextSources } from "@/server/services/company-context/list-company-context-sources";
import { OnboardingFrame } from "@/shared-components/onboarding-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextOnboardingPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The creator is always the owner, so only a member following the URL is turned away.
/** Gates the step to managers and frames it full screen, outside the app shell. */
export async function CompanyContextOnboardingPanel({
  orgSlug,
}: CompanyContextOnboardingPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgRoute({ slug: orgSlug }),
  );
  const sources = await listCompanyContextSources({
    organizationId: workspace.organizationId,
  });

  return (
    <OnboardingFrame>
      <CompanyContextOnboardingStep
        organizationId={workspace.organizationId}
        organizationName={workspace.organizationName}
        orgSlug={workspace.organizationSlug}
        sources={sources}
        serverNow={new Date()}
      />
    </OnboardingFrame>
  );
}
