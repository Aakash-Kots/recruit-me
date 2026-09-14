import { InvitePanel } from "@/app/org/[orgSlug]/components/invite-panel";
import { JoinLinksManager } from "@/app/org/[orgSlug]/components/join-links-manager";
import { MemberList } from "@/app/org/[orgSlug]/components/member-list";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { requireWorkspace } from "@/server/organizations";
import { listJoinLinks } from "@/server/services/organizations/list-join-links";
import { listOrganizationMembers } from "@/server/services/organizations/list-organization-members";
import { listPendingInvitations } from "@/server/services/organizations/list-pending-invitations";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MembersPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The member list, plus the invitation tools for those allowed to use them. */
export async function MembersPanel({ orgSlug }: MembersPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);

  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };
  const [members, pendingInvitations, joinLinks] = await Promise.all([
    listOrganizationMembers(scope),
    isManager ? listPendingInvitations(scope) : [],
    isManager ? listJoinLinks(scope) : [],
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Members" meta={pluralize(members.length, "member")} />

      <MemberList
        organizationId={workspace.organizationId}
        members={members}
        viewerMemberId={workspace.memberId}
        viewerRole={workspace.role}
      />

      {isManager ? (
        <>
          <InvitePanel
            organizationId={workspace.organizationId}
            viewerRole={workspace.role}
            pendingInvitations={pendingInvitations}
          />
          <JoinLinksManager
            organizationId={workspace.organizationId}
            joinLinks={joinLinks}
          />
        </>
      ) : null}
    </div>
  );
}
