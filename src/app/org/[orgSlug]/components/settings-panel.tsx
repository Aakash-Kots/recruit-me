import { CallLinkEditor } from "@/app/org/[orgSlug]/components/call-link-editor";
import { WorkspaceSettingsForm } from "@/app/org/[orgSlug]/components/workspace-settings-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { requireWorkspaceRole } from "@/server/organizations";
import { listCallLinks } from "@/server/services/calls/list-call-links";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates settings to managers and renders the form. */
export async function SettingsPanel({ orgSlug }: SettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
  );
  const callLinks = await listCallLinks({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <WorkspaceSettingsForm
        organizationId={workspace.organizationId}
        name={workspace.organizationName}
        slug={workspace.organizationSlug}
      />
      <CallLinkEditor
        organizationId={workspace.organizationId}
        callLinks={callLinks}
      />
    </div>
  );
}
