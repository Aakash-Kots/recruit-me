import Link from "next/link";
import { OrgEntryFrame } from "@/app/org/components/org-entry-frame";
import { JoinWorkspaceForm } from "@/app/org/join/[token]/components/join-workspace-form";
import { ORGANIZATION_ROLE_LABELS } from "@/lib/constants/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireUser } from "@/server/auth";
import { findJoinLinkPreview } from "@/server/services/organizations/find-join-link-preview";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { Button } from "@/shadcn-components/button";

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
      <OrgEntryFrame
        title="This link is no longer valid"
        description="It may have expired or been revoked. Ask whoever sent it for a new one."
      >
        <Button variant="outline" className="cursor-pointer" asChild>
          <Link href={AppRoute.Dashboard}>Back to your profile</Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  const membership = await findOrganizationMember({
    organizationId: preview.organizationId,
    userId: user.id,
  });
  if (membership) {
    return (
      <OrgEntryFrame
        title={`You are already in ${preview.organizationName}`}
        description="Following the link again changes nothing."
      >
        <Button className="cursor-pointer" asChild>
          <Link href={buildOrgRoute({ slug: preview.organizationSlug })}>
            Open workspace
          </Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  return (
    <OrgEntryFrame
      title={`Join ${preview.organizationName}`}
      description={`You will join as ${ORGANIZATION_ROLE_LABELS[preview.role].toLowerCase()}, signed in as ${user.email}.`}
    >
      <JoinWorkspaceForm token={token} />
    </OrgEntryFrame>
  );
}
