import { LinkBreak } from "@phosphor-icons/react/ssr";
import { OrgAlreadyMemberState } from "@/app/org/components/org-already-member-state";
import { OrgClosedState } from "@/app/org/components/org-closed-state";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { JoinWorkspaceForm } from "@/app/org/join/[token]/components/join-workspace-form";
import { ORGANIZATION_ROLE_LABELS } from "@/lib/constants/organizations";
import { StatusTone } from "@/lib/enums/status";
import { requireUser } from "@/server/auth";
import { findJoinLinkPreview } from "@/server/services/organizations/find-join-link-preview";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { EntryFrame } from "@/shared-components/entry-frame";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JoinLinkPanelProps = {
  token: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Shows what the link admits the viewer to, or why it no longer can. */
export async function JoinLinkPanel({ token }: JoinLinkPanelProps) {
  const user = await requireUser();
  const preview = await findJoinLinkPreview({ token });

  if (!preview) {
    return (
      <OrgClosedState
        icon={LinkBreak}
        title="This link is no longer valid"
        description="It may have expired or been revoked. Ask whoever sent it for a new one."
      />
    );
  }

  const membership = await findOrganizationMember({
    organizationId: preview.organizationId,
    userId: user.id,
  });
  if (membership) {
    return (
      <OrgAlreadyMemberState
        organizationName={preview.organizationName}
        organizationSlug={preview.organizationSlug}
        description="Following the link again changes nothing."
      />
    );
  }

  return (
    <EntryFrame>
      <OrgEntryHeading title={`Join ${preview.organizationName}`} />
      <div className="border-border bg-muted/50 dark:bg-card flex w-full flex-col gap-4 rounded-md border p-4.5">
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Role</span>
            <StatusLabel
              tone={StatusTone.Gray}
              label={ORGANIZATION_ROLE_LABELS[preview.role]}
            />
          </div>
          <p className="text-muted-foreground break-words">
            Signed in as{" "}
            <span className="text-foreground font-medium">{user.email}</span>
          </p>
        </div>
        <JoinWorkspaceForm token={token} />
      </div>
    </EntryFrame>
  );
}
