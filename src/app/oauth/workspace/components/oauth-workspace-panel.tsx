import { Buildings } from "@phosphor-icons/react/ssr";
import { OAuthCancelButton } from "@/app/oauth/components/oauth-cancel-button";
import { OAuthClosedState } from "@/app/oauth/components/oauth-closed-state";
import { OAuthWorkspaceForm } from "@/app/oauth/workspace/components/oauth-workspace-form";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { OAUTH_UNNAMED_CLIENT_LABEL } from "@/lib/constants/workspace-mcp";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { requireUser } from "@/server/auth";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import { findOAuthClientName } from "@/server/services/workspace-mcp/find-oauth-client-name";
import { EmptyState } from "@/shared-components/empty-state";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthWorkspacePanelProps = {
  clientId: string | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The visitor's workspaces, one of which the connecting app will be allowed to read. */
export async function OAuthWorkspacePanel({
  clientId,
}: OAuthWorkspacePanelProps) {
  if (clientId === undefined) return <OAuthClosedState />;

  const user = await requireUser();
  const [workspaces, clientName] = await Promise.all([
    listUserOrganizations({ userId: user.id }),
    findOAuthClientName({ clientId }),
  ]);
  const appName = clientName ?? OAUTH_UNNAMED_CLIENT_LABEL;

  if (workspaces.length === 0) {
    return (
      <EntryFrame>
        <OrgEntryHeading title={`Connect ${appName}`} />
        <div className="w-full">
          <EmptyState
            icon={Buildings}
            title="No workspace to connect"
            description="You aren't a member of any workspace yet. Join or create one, then connect again."
            placement={EmptyStatePlacement.Standalone}
          />
        </div>
        <OAuthCancelButton />
      </EntryFrame>
    );
  }

  return (
    <EntryFrame>
      <OrgEntryHeading
        title={`Connect ${appName}`}
        description="Choose the workspace it may read. It can only ever see this one."
      />
      <OAuthWorkspaceForm workspaces={workspaces} userEmail={user.email} />
    </EntryFrame>
  );
}
