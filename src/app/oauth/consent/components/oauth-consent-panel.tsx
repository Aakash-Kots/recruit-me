import { Check } from "@phosphor-icons/react/ssr";
import { OAuthClosedState } from "@/app/oauth/components/oauth-closed-state";
import { OAuthConsentForm } from "@/app/oauth/consent/components/oauth-consent-form";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import {
  OAUTH_UNNAMED_CLIENT_LABEL,
  WORKSPACE_MCP_SCOPE_DESCRIPTIONS,
} from "@/lib/constants/workspace-mcp";
import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";
import { getSession } from "@/server/auth";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import { findOAuthClientName } from "@/server/services/workspace-mcp/find-oauth-client-name";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthConsentPanelProps = {
  clientId: string | undefined;
  redirectUri: string | undefined;
  requestedScope: string | undefined;
};

type ConsentDetailRowProps = {
  label: string;
  value: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The host is the one part of the request the connecting app cannot choose
// freely: authorize matched it against the URIs the client registered.
/** The host a code will be sent to, or null when the URI does not parse. */
function toRedirectHost(redirectUri: string): string | null {
  try {
    return new URL(redirectUri).host;
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ConsentDetailRow({ label, value }: ConsentDetailRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Who is asking, for which workspace, what they may do, and the answer buttons. */
export async function OAuthConsentPanel({
  clientId,
  redirectUri,
  requestedScope,
}: OAuthConsentPanelProps) {
  const current = await getSession();
  const redirectHost = redirectUri ? toRedirectHost(redirectUri) : null;
  if (!current || !clientId || !redirectHost) return <OAuthClosedState />;

  const [workspaces, clientName] = await Promise.all([
    listUserOrganizations({ userId: current.user.id }),
    findOAuthClientName({ clientId }),
  ]);
  const workspace = workspaces.find(
    (candidate) => candidate.id === current.session.activeOrganizationId,
  );
  if (!workspace) return <OAuthClosedState />;

  const appName = clientName ?? OAUTH_UNNAMED_CLIENT_LABEL;
  const requestedScopes = requestedScope?.split(" ") ?? [];
  const grantedScopes = Object.values(WorkspaceMcpScope).filter((scope) =>
    requestedScopes.includes(scope),
  );

  return (
    <EntryFrame>
      <OrgEntryHeading
        title={`Allow ${appName} to read ${workspace.name}?`}
        description="Only approve a connection you started yourself, for example with claude mcp add."
      />
      <div className="border-border bg-muted/50 dark:bg-card flex w-full flex-col gap-4 rounded-md border p-4.5">
        <div className="flex flex-col gap-2">
          <ConsentDetailRow label="App" value={appName} />
          <ConsentDetailRow label="Returns to" value={redirectHost} />
          <ConsentDetailRow label="Workspace" value={workspace.name} />
          <ConsentDetailRow label="Signed in as" value={current.user.email} />
        </div>
        <ul className="border-border flex flex-col gap-2 border-t pt-4 text-sm">
          {grantedScopes.map((scope) => (
            <li key={scope} className="flex items-start gap-2">
              <Check
                aria-hidden
                className="text-primary mt-0.5 size-4 shrink-0"
              />
              <span>{WORKSPACE_MCP_SCOPE_DESCRIPTIONS[scope]}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs text-pretty">
          Read-only: it can&apos;t change anything in the workspace, and it
          loses access as soon as you leave it.
        </p>
      </div>
      <OAuthConsentForm />
    </EntryFrame>
  );
}
