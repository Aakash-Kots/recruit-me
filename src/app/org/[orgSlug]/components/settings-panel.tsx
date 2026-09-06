import { CallLinkEditor } from "@/app/org/[orgSlug]/components/call-link-editor";
import { GithubInstallationPanel } from "@/app/org/[orgSlug]/components/github-installation-panel";
import { IntegrationPanel } from "@/app/org/[orgSlug]/components/integration-panel";
import { WorkspaceSettingsForm } from "@/app/org/[orgSlug]/components/workspace-settings-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { GithubConnectOutcome } from "@/lib/enums/github-app";
import { IntegrationProvider } from "@/lib/enums/integrations";
import { requireWorkspaceRole } from "@/server/organizations";
import { listCallLinks } from "@/server/services/calls/list-call-links";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";
import { readIntegration } from "@/server/services/integrations/read-integration";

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
  const [callLinks, githubInstallation, calIntegration] = await Promise.all([
    listCallLinks({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
    }),
    findGithubInstallation({ organizationId: workspace.organizationId }),
    readIntegration({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      provider: IntegrationProvider.CalCom,
    }),
  ]);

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
        hasSchedulingIntegration={calIntegration !== null}
      />
      <IntegrationPanel
        organizationId={workspace.organizationId}
        integration={calIntegration}
      />
      <GithubInstallationPanel
        organizationId={workspace.organizationId}
        installation={githubInstallation}
        connectOutcome={connectOutcome}
      />
    </div>
  );
}
