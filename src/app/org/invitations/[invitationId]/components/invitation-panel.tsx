import Link from "next/link";
import {
  CheckCircle,
  EnvelopeSimple,
  HourglassSimple,
  Warning,
} from "@phosphor-icons/react/ssr";
import { OrgAlreadyMemberState } from "@/app/org/components/org-already-member-state";
import { OrgClosedState } from "@/app/org/components/org-closed-state";
import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { InvitationResponseForm } from "@/app/org/invitations/[invitationId]/components/invitation-response-form";
import { InvitationSwitchAccountButton } from "@/app/org/invitations/[invitationId]/components/invitation-switch-account-button";
import { ORGANIZATION_ROLE_LABELS } from "@/lib/constants/organizations";
import {
  InvitationPageState,
  InvitationStatus,
} from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import type { InvitationPreview } from "@/lib/types/organizations";
import { requireUser } from "@/server/auth";
import { findInvitationPreview } from "@/server/services/organizations/find-invitation-preview";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EntryFrame } from "@/shared-components/entry-frame";
import { StatusLabel } from "@/shared-components/status-label";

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
      <OrgClosedState
        icon={EnvelopeSimple}
        title="Invitation not found"
        description="This link does not match any invitation. Check it was copied in full."
      />
    );
  }

  if (state === InvitationPageState.AlreadyMember) {
    return (
      <OrgAlreadyMemberState
        organizationName={preview.organizationName}
        organizationSlug={preview.organizationSlug}
        description="There is nothing left to accept."
      />
    );
  }

  if (state === InvitationPageState.Answered) {
    return (
      <OrgClosedState
        icon={CheckCircle}
        title="This invitation has already been answered"
        description={`It was ${preview.status}. Ask ${preview.inviterName} for a new one if that was a mistake.`}
      />
    );
  }

  if (state === InvitationPageState.Expired) {
    return (
      <OrgClosedState
        icon={HourglassSimple}
        title="This invitation has expired"
        description={`Ask ${preview.inviterName} to send a new one.`}
      />
    );
  }

  if (state === InvitationPageState.EmailMismatch) {
    return (
      <EntryFrame>
        <OrgEntryHeading title="This invitation was sent to someone else" />
        <div className="flex w-full flex-col gap-2">
          <AlertBanner tone={StatusTone.Amber} icon={Warning}>
            <span className="break-words">
              It is addressed to {preview.email}, but you are signed in as{" "}
              {user.email}. Sign in with the invited address to accept it.
            </span>
          </AlertBanner>
          <div className="mt-2 flex flex-col gap-2">
            <InvitationSwitchAccountButton invitationId={preview.id} />
            <Button variant="outline" className="h-9.5 w-full" asChild>
              <Link href={AppRoute.Dashboard}>Back to your profile</Link>
            </Button>
          </div>
        </div>
      </EntryFrame>
    );
  }

  return (
    <EntryFrame>
      <OrgEntryHeading title={`Join ${preview.organizationName}`} />
      <div className="border-border bg-muted/50 dark:bg-card flex w-full flex-col gap-4 rounded-md border p-4.5">
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
          <span className="text-foreground font-medium">
            {preview.inviterName}
          </span>
          invited you as
          <StatusLabel
            tone={StatusTone.Gray}
            label={ORGANIZATION_ROLE_LABELS[preview.role]}
          />
        </p>
        <InvitationResponseForm
          invitationId={preview.id}
          organizationSlug={preview.organizationSlug}
        />
      </div>
    </EntryFrame>
  );
}
