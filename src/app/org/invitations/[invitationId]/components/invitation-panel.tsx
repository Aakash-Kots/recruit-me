import Link from "next/link";
import { OrgEntryFrame } from "@/app/org/components/org-entry-frame";
import { InvitationResponseForm } from "@/app/org/invitations/[invitationId]/components/invitation-response-form";
import { ORGANIZATION_ROLE_LABELS } from "@/lib/constants/organizations";
import {
  InvitationPageState,
  InvitationStatus,
} from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { InvitationPreview } from "@/lib/types/organizations";
import { requireUser } from "@/server/auth";
import { findInvitationPreview } from "@/server/services/organizations/find-invitation-preview";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitationPanelProps = {
  invitationId: string;
};

type ResolveInvitationPageStateInput = {
  preview: InvitationPreview | null;
  viewerEmail: string;
  isMember: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ordered so the most final fact wins: an answered invitation stays answered
// even if it has also expired, and membership trumps everything.
/** Pick the one state the page should render for this viewer. */
function resolveInvitationPageState({
  preview,
  viewerEmail,
  isMember,
}: ResolveInvitationPageStateInput): InvitationPageState {
  if (!preview) return InvitationPageState.Missing;
  if (isMember) return InvitationPageState.AlreadyMember;
  if (preview.status !== InvitationStatus.Pending) {
    return InvitationPageState.Answered;
  }
  if (preview.expiresAt.getTime() <= Date.now()) {
    return InvitationPageState.Expired;
  }
  if (preview.email.toLowerCase() !== viewerEmail.toLowerCase()) {
    return InvitationPageState.EmailMismatch;
  }
  return InvitationPageState.Open;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Resolves the invitation against the viewer and renders the matching state. */
export async function InvitationPanel({ invitationId }: InvitationPanelProps) {
  const user = await requireUser();
  const preview = await findInvitationPreview({ invitationId });
  const membership = preview
    ? await findOrganizationMember({
        organizationId: preview.organizationId,
        userId: user.id,
      })
    : null;

  const state = resolveInvitationPageState({
    preview,
    viewerEmail: user.email,
    isMember: membership !== null,
  });

  if (!preview || state === InvitationPageState.Missing) {
    return (
      <OrgEntryFrame
        title="Invitation not found"
        description="This link does not match any invitation. Check it was copied in full."
      >
        <Button variant="outline" className="cursor-pointer" asChild>
          <Link href={AppRoute.Dashboard}>Back to your profile</Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  if (state === InvitationPageState.AlreadyMember) {
    return (
      <OrgEntryFrame
        title={`You are already in ${preview.organizationName}`}
        description="There is nothing left to accept."
      >
        <Button className="cursor-pointer" asChild>
          <Link href={buildOrgRoute({ slug: preview.organizationSlug })}>
            Open workspace
          </Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  if (state === InvitationPageState.Answered) {
    return (
      <OrgEntryFrame
        title="This invitation has already been answered"
        description={`It was ${preview.status}. Ask ${preview.inviterName} for a new one if that was a mistake.`}
      >
        <Button variant="outline" className="cursor-pointer" asChild>
          <Link href={AppRoute.Dashboard}>Back to your profile</Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  if (state === InvitationPageState.Expired) {
    return (
      <OrgEntryFrame
        title="This invitation has expired"
        description={`Ask ${preview.inviterName} to send a new one.`}
      >
        <Button variant="outline" className="cursor-pointer" asChild>
          <Link href={AppRoute.Dashboard}>Back to your profile</Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  if (state === InvitationPageState.EmailMismatch) {
    return (
      <OrgEntryFrame
        title="This invitation was sent to someone else"
        description={`It is addressed to ${preview.email}, but you are signed in as ${user.email}. Sign in with the invited address to accept it.`}
      >
        <Button variant="outline" className="cursor-pointer" asChild>
          <Link href={AppRoute.Dashboard}>Back to your profile</Link>
        </Button>
      </OrgEntryFrame>
    );
  }

  return (
    <OrgEntryFrame
      title={`Join ${preview.organizationName}`}
      description={`${preview.inviterName} invited you as ${ORGANIZATION_ROLE_LABELS[preview.role].toLowerCase()}.`}
    >
      <InvitationResponseForm
        invitationId={preview.id}
        organizationSlug={preview.organizationSlug}
      />
    </OrgEntryFrame>
  );
}
