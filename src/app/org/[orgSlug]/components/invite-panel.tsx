"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PaperPlaneTilt, Warning, X } from "@phosphor-icons/react";
import {
  cancelInvitation,
  inviteMember,
} from "@/app/org/[orgSlug]/actions";
import {
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
} from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import { buildOrgInvitationRoute } from "@/lib/helpers/routes/build-org-route";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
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

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitePanelProps = {
  organizationId: string;
  viewerRole: OrganizationRole;
  pendingInvitations: PendingInvitationSummary[];
};

type PendingInvitationRowProps = {
  invitation: PendingInvitationSummary;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PendingInvitationRow({
  invitation,
  onCancel,
}: PendingInvitationRowProps) {
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-mono text-sm">{invitation.email}</span>
        <span className="text-muted-foreground text-xs">
          {ORGANIZATION_ROLE_LABELS[invitation.role]} · expires{" "}
          {formatCalendarDate(invitation.expiresAt)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <CopyLinkButton
          path={buildOrgInvitationRoute({ invitationId: invitation.id })}
          label="Copy link"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={onCancel}
        >
          <X />
          Cancel
        </Button>
      </div>
    </li>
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
  const router = useRouter();
  const [invitations, setInvitations] = useState(pendingInvitations);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>(OrganizationRole.Member);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const invitableRoles = toGrantableRoles(viewerRole);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSending(true);
    setErrorMessage(null);

    const result = await inviteMember({ organizationId, email, role });
    setIsSending(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setInvitations(result.data);
    setEmail("");
    router.refresh();
  }

  async function handleCancel(invitation: PendingInvitationSummary) {
    const previousInvitations = invitations;
    setInvitations(invitations.filter((entry) => entry.id !== invitation.id));
    setErrorMessage(null);

    const result = await cancelInvitation({ invitationId: invitation.id });
    if (!result.ok) {
      setInvitations(previousInvitations);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite by email</CardTitle>
        <CardDescription>
          Only the invited address can accept. Copy the link and send it to
          them.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="invite-email">Email</Label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              placeholder="teammate@company.com"
              required
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="invite-role">Role</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as OrganizationRole)}
            >
              <SelectTrigger id="invite-role" className="cursor-pointer">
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
          <Button type="submit" className="cursor-pointer" disabled={isSending}>
            <PaperPlaneTilt />
            {isSending ? "Sending…" : "Invite"}
          </Button>
        </form>
        <p className="text-muted-foreground text-xs">
          {ORGANIZATION_ROLE_DESCRIPTIONS[role]}
        </p>

        {errorMessage ? (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {invitations.length > 0 ? (
          <ul className="divide-border divide-y border-t">
            {invitations.map((invitation) => (
              <PendingInvitationRow
                key={invitation.id}
                invitation={invitation}
                onCancel={() => handleCancel(invitation)}
              />
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
