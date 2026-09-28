"use client";

import { useState } from "react";
import { PaperPlaneTilt, X } from "@phosphor-icons/react";
import {
  cancelInvitation,
  inviteMember,
} from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
} from "@/lib/constants/organizations";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrganizationRole } from "@/lib/enums/organizations";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import { buildOrgInvitationRoute } from "@/lib/helpers/routes/build-org-route";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { CopyLinkButton } from "@/shared-components/copy-link-button";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitePanelProps = {
  organizationId: string;
  viewerRole: OrganizationRole;
  pendingInvitations: PendingInvitationSummary[];
};

type InviteFormProps = {
  email: string;
  role: OrganizationRole;
  invitableRoles: OrganizationRole[];
  onEmailChange: (email: string) => void;
  onRoleChange: (role: OrganizationRole) => void;
  onSubmit: (event: React.FormEvent) => void;
};

type PendingInvitationRowProps = {
  invitation: PendingInvitationSummary;
  /** Still a stand-in: the server has not returned the real invitation yet. */
  isSending: boolean;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function InviteForm({
  email,
  role,
  invitableRoles,
  onEmailChange,
  onRoleChange,
  onSubmit,
}: InviteFormProps) {
  return (
    <div className="border-border flex flex-col gap-2 border-b px-4 py-3">
      <form
        onSubmit={onSubmit}
        className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            value={email}
            placeholder="teammate@company.com"
            required
            onChange={(event) => onEmailChange(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:w-36">
          <Label htmlFor="invite-role">Role</Label>
          <Select
            value={role}
            onValueChange={(value) => onRoleChange(value as OrganizationRole)}
          >
            <SelectTrigger id="invite-role" className="w-full cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {invitableRoles.map((entry) => (
                <SelectItem key={entry} value={entry} className="cursor-pointer">
                  {ORGANIZATION_ROLE_LABELS[entry]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <PrimaryCtaButton type="submit" className="cursor-pointer">
          <PaperPlaneTilt />
          Invite
        </PrimaryCtaButton>
      </form>
      <p className="text-muted-foreground text-xs">
        {ORGANIZATION_ROLE_DESCRIPTIONS[role]}
      </p>
    </div>
  );
}

// A stand-in row has no real id yet, so it hides the link and cancel controls
// rather than offering ones that would point at nothing.
function PendingInvitationRow({
  invitation,
  isSending,
  onCancel,
}: PendingInvitationRowProps) {
  return (
    <ListBoxRow>
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
          isSending && "opacity-60",
        )}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-sm">{invitation.email}</span>
            <StatusLabel
              tone={StatusTone.Gray}
              label={ORGANIZATION_ROLE_LABELS[invitation.role]}
            />
          </div>
          <span className="text-muted-foreground text-xs">
            {isSending
              ? "Sending…"
              : `invited by ${invitation.inviterName} · expires ${formatCalendarDate(invitation.expiresAt)}`}
          </span>
        </div>
        {isSending ? null : (
          <div className="flex shrink-0 items-center gap-2">
            <CopyLinkButton
              path={buildOrgInvitationRoute({ invitationId: invitation.id })}
              label="Copy link"
            />
            <Button
              type="button"
              variant="danger"
              size="sm"
              className="cursor-pointer"
              onClick={onCancel}
            >
              <X />
              Cancel
            </Button>
          </div>
        )}
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// No email is sent: the inviter copies the link and passes it on themselves,
// so the pending list doubles as the place to find a link again.
/** Sends email-bound invitations and lists the ones still open. */
export function InvitePanel({
  organizationId,
  viewerRole,
  pendingInvitations,
}: InvitePanelProps) {
  const { state: invitations, commit } =
    useOptimisticAction(pendingInvitations);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>(OrganizationRole.Member);

  const invitableRoles = toGrantableRoles(viewerRole);

  function handleSubmitInvite(event: React.FormEvent) {
    event.preventDefault();
    const submittedEmail = email;
    // Appended because the list is oldest first. Only the email and role show
    // while it is sending; the refreshed list replaces the rest.
    const standIn: PendingInvitationSummary = {
      id: crypto.randomUUID(),
      organizationId,
      organizationName: "",
      organizationSlug: "",
      email: submittedEmail,
      role,
      inviterName: "",
      expiresAt: new Date(),
    };
    setEmail("");
    commit({
      apply: (current) => [...current, standIn],
      action: () => inviteMember({ organizationId, email: submittedEmail, role }),
      onError: () => setEmail(submittedEmail),
    });
  }

  function handleCancelInvitation(invitation: PendingInvitationSummary) {
    commit({
      apply: (current) => current.filter((entry) => entry.id !== invitation.id),
      action: () => cancelInvitation({ invitationId: invitation.id }),
    });
  }

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex min-w-0 flex-col py-1">
          <h2 className="text-sm font-semibold">Invite by email</h2>
          <p className="text-muted-foreground text-xs">
            Only the invited address can accept. Copy the link and send it to
            them.
          </p>
        </div>
      </ListBoxHeader>

      <InviteForm
        email={email}
        role={role}
        invitableRoles={invitableRoles}
        onEmailChange={setEmail}
        onRoleChange={setRole}
        onSubmit={handleSubmitInvite}
      />

      <ListBoxRows>
        {invitations.length === 0 ? (
          <ListBoxRow>
            <p className="text-muted-foreground text-sm">No pending invitations</p>
          </ListBoxRow>
        ) : (
          invitations.map((invitation) => (
            <PendingInvitationRow
              key={invitation.id}
              invitation={invitation}
              isSending={
                !pendingInvitations.some((entry) => entry.id === invitation.id)
              }
              onCancel={() => handleCancelInvitation(invitation)}
            />
          ))
        )}
      </ListBoxRows>
    </ListBox>
  );
}
