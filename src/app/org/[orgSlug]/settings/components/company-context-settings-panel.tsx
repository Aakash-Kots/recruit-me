import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { CompanyContextEditorPlacement } from "@/lib/enums/company-context";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { listCompanyContextSources } from "@/server/services/company-context/list-company-context-sources";
import { CompanyContextSourcesEditor } from "@/shared-components/company-context/company-context-sources-editor";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSettingsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's company documents, for managers only. */
export async function CompanyContextSettingsPanel({
  orgSlug,
}: CompanyContextSettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgTabRoute({
      slug: orgSlug,
      section: OrgSection.Settings,
      tab: OrgSettingsTab.Members,
    }),
  );
  const sources = await listCompanyContextSources({
    organizationId: workspace.organizationId,
  });

  return (
    <CompanyContextSourcesEditor
      placement={CompanyContextEditorPlacement.Settings}
      organizationId={workspace.organizationId}
      sources={sources}
      serverNow={new Date()}
    />
  );
}
