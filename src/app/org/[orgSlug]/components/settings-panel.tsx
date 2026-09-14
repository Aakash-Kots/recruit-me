import { CallLinkEditor } from "@/app/org/[orgSlug]/components/call-link-editor";
import { GithubInstallationPanel } from "@/app/org/[orgSlug]/components/github-installation-panel";
import { WorkspaceSettingsForm } from "@/app/org/[orgSlug]/components/workspace-settings-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { GithubConnectOutcome } from "@/lib/enums/github-app";
import { requireWorkspaceRole } from "@/server/organizations";
import { listCallLinks } from "@/server/services/calls/list-call-links";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsPanelProps = {
  orgSlug: string;
  /** Set only when the viewer just came back from a GitHub installation. */
  connectOutcome: GithubConnectOutcome | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates settings to managers and renders the form. */
export async function SettingsPanel({
  orgSlug,
  connectOutcome,
}: SettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
  );
  const [callLinks, githubInstallation] = await Promise.all([
    listCallLinks({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
    }),
    findGithubInstallation({ organizationId: workspace.organizationId }),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Settings" />
      <WorkspaceSettingsForm
        organizationId={workspace.organizationId}
        name={workspace.organizationName}
        slug={workspace.organizationSlug}
      />
      <CallLinkEditor
        organizationId={workspace.organizationId}
        callLinks={callLinks}
      />
      <GithubInstallationPanel
        organizationId={workspace.organizationId}
        installation={githubInstallation}
        connectOutcome={connectOutcome}
      />
    </div>
  );
}
