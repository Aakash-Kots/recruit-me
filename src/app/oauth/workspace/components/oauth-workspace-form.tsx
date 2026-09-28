"use client";

import { useId, useState } from "react";
import { XCircle } from "@phosphor-icons/react";
import { selectOAuthWorkspace } from "@/app/oauth/actions";
import { OAuthDenyButton } from "@/app/oauth/components/oauth-deny-button";
import { useOAuthRedirect } from "@/hooks/use-oauth-redirect";
import { authClient } from "@/lib/auth-client";
import { ORGANIZATION_ROLE_LABELS } from "@/lib/constants/organizations";
import { AvatarSize } from "@/lib/enums/avatar";
import { StatusTone } from "@/lib/enums/status";
import { OAuthDecision } from "@/lib/enums/workspace-mcp";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import type { OAuthRedirectResponse } from "@/lib/types/workspace-mcp";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { WorkspaceMark } from "@/shared-components/workspace-mark";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthWorkspaceFormProps = {
  workspaces: WorkspaceSummary[];
  userEmail: string;
};

type WorkspaceOptionProps = {
  idPrefix: string;
  workspace: WorkspaceSummary;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The pick lands on the session first, because continue re-runs authorize and
// consentReferenceId reads the workspace from there.
/** Record the picked workspace, then ask the provider where the flow goes next. */
async function continueWithWorkspace(
  organizationId: string,
): Promise<OAuthRedirectResponse> {
  const selection = await selectOAuthWorkspace({ organizationId });
  if (!selection.ok) {
    return { data: null, error: { message: selection.error.message } };
  }
  return authClient.oauth2.continue({ postLogin: true });
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function WorkspaceOption({ idPrefix, workspace }: WorkspaceOptionProps) {
  const itemId = `${idPrefix}-workspace-${workspace.id}`;

  return (
    <Label
      htmlFor={itemId}
      className="border-border hover:border-primary has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex cursor-pointer items-center gap-3 rounded-md border p-3 font-normal transition-colors"
    >
      <WorkspaceMark name={workspace.name} size={AvatarSize.Md} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{workspace.name}</span>
        <span className="text-muted-foreground text-xs">
          {ORGANIZATION_ROLE_LABELS[workspace.role]}
        </span>
      </span>
      <RadioGroupItem
        id={itemId}
        value={workspace.id}
        className="cursor-pointer"
      />
    </Label>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Pick one workspace and continue the connection, or cancel it. */
export function OAuthWorkspaceForm({
  workspaces,
  userEmail,
}: OAuthWorkspaceFormProps) {
  const idPrefix = useId();
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(
    workspaces[0]?.id ?? "",
  );
  const redirect = useOAuthRedirect();
  const { pendingDecision, errorMessage, followOAuthRedirect } = redirect;
  const isAnswering = pendingDecision !== null;

  return (
    <div className="flex w-full flex-col gap-4">
      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}
      <RadioGroup
        aria-label="Workspace to connect"
        value={selectedWorkspaceId}
        onValueChange={setSelectedWorkspaceId}
        className="flex flex-col gap-2"
      >
        {workspaces.map((workspace) => (
          <WorkspaceOption
            key={workspace.id}
            idPrefix={idPrefix}
            workspace={workspace}
          />
        ))}
      </RadioGroup>
      <p className="text-muted-foreground text-sm break-words">
        Signed in as{" "}
        <span className="text-foreground font-medium">{userEmail}</span>
      </p>
      <div className="flex flex-col gap-2">
        <PrimaryCtaButton
          type="button"
          className="h-9.5 w-full"
          disabled={isAnswering || selectedWorkspaceId === ""}
          onClick={() =>
            followOAuthRedirect({
              decision: OAuthDecision.Allow,
              request: () => continueWithWorkspace(selectedWorkspaceId),
            })
          }
        >
          {pendingDecision === OAuthDecision.Allow ? "Continuing…" : "Continue"}
        </PrimaryCtaButton>
        <OAuthDenyButton
          redirect={redirect}
          label="Cancel"
          pendingLabel="Cancelling…"
        />
      </div>
    </div>
  );
}
