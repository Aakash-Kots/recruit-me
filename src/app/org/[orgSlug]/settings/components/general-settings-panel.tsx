import { AiKeysSettingsCard } from "@/app/org/[orgSlug]/settings/components/ai-keys-settings-card";
import { WorkspaceSettingsForm } from "@/app/org/[orgSlug]/settings/components/workspace-settings-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { listOrganizationAiKeys } from "@/server/services/organizations/list-organization-ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GeneralSettingsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's name, slug and candidate AI keys, for managers only. */
export async function GeneralSettingsPanel({
  orgSlug,
}: GeneralSettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgTabRoute({
      slug: orgSlug,
      section: OrgSection.Settings,
      tab: OrgSettingsTab.Members,
    }),
  );
  const aiKeys = await listOrganizationAiKeys({
    organizationId: workspace.organizationId,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <WorkspaceSettingsForm
        organizationId={workspace.organizationId}
        name={workspace.organizationName}
        slug={workspace.organizationSlug}
      />
      <AiKeysSettingsCard
        organizationId={workspace.organizationId}
        aiKeys={aiKeys}
      />
    </div>
  );
}
