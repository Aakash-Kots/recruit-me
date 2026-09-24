import { GithubInstallationPanel } from "@/app/org/[orgSlug]/settings/components/github-installation-panel";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { GithubConnectOutcome } from "@/lib/enums/github-app";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubSettingsPanelProps = {
  orgSlug: string;
  /** Set only when the viewer just came back from a GitHub installation. */
  connectOutcome: GithubConnectOutcome | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's GitHub App installation, for managers only. */
export async function GithubSettingsPanel({
  orgSlug,
  connectOutcome,
}: GithubSettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgTabRoute({
      slug: orgSlug,
      section: OrgSection.Settings,
      tab: OrgSettingsTab.Members,
    }),
  );
  const githubInstallation = await findGithubInstallation({
    organizationId: workspace.organizationId,
  });

  return (
    <GithubInstallationPanel
      organizationId={workspace.organizationId}
      installation={githubInstallation}
      connectOutcome={connectOutcome}
    />
  );
}
