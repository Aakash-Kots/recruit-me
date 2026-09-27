import { WorkspaceSettingsForm } from "@/app/org/[orgSlug]/settings/components/workspace-settings-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GeneralSettingsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's name and slug, for managers only. */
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

  return (
    <div className="flex w-full flex-col gap-6">
      <WorkspaceSettingsForm
        organizationId={workspace.organizationId}
        name={workspace.organizationName}
        slug={workspace.organizationSlug}
      />
    </div>
  );
}
