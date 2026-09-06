"use client";

import { LinkSimple, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  createLeadBookingInvite,
  revokeLeadBookingInvite,
} from "@/app/org/[orgSlug]/actions";
import { CALL_KIND_LABELS } from "@/lib/constants/calls";
import { BOOKING_INVITE_STATUS_LABELS } from "@/lib/constants/integrations";
import { CallBookingInviteStatus, CallKind } from "@/lib/enums/calls";
import type { CallLinkSummary } from "@/lib/types/calls";
import type { BookingInviteSummary } from "@/lib/types/integrations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { CopyValueButton } from "@/shared-components/copy-value-button";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BookingInvitePanelProps = {
  organizationId: string;
  leadId: string;
  /** Already narrowed to links that have proven they carry the booking question. */
  verifiedCallLinks: CallLinkSummary[];
  invites: BookingInviteSummary[];
};

type BookingInviteRowProps = {
  invite: BookingInviteSummary;
  isBusy: boolean;
  onRevoke: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BookingInviteRow({ invite, isBusy, onRevoke }: BookingInviteRowProps) {
  const isActive = invite.status === CallBookingInviteStatus.Active;

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">
          {CALL_KIND_LABELS[invite.kind]}
        </span>
        <Badge variant={isActive ? "secondary" : "outline"}>
          {BOOKING_INVITE_STATUS_LABELS[invite.status]}
        </Badge>
        <span className="text-muted-foreground text-xs">
          {invite.bookingCount === 0
            ? "Not booked yet"
            : `Booked ${invite.bookingCount}×`}{" "}
          · expires <LocalDateTime value={invite.expiresAt} />
        </span>
      </div>

      <div className="flex items-center gap-2">
        <code className="bg-muted text-muted-foreground min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs">
          {invite.bookingUrl}
        </code>
        {isActive ? (
          <>
            <CopyValueButton value={invite.bookingUrl} label="Copy" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isBusy}
              className="cursor-pointer"
              onClick={onRevoke}
            >
              Revoke
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered only where scheduling is actually connected, so this is never an
// upsell: a workspace that has not connected Cal.com sees the schedule form and
// nothing else. A revoked link still resolves reschedules it already produced.
/** Mints, copies and revokes the booking links sent to one candidate. */
export function BookingInvitePanel({
  organizationId,
  leadId,
  verifiedCallLinks,
  invites: initialInvites,
}: BookingInvitePanelProps) {
  const router = useRouter();
  const [invites, setInvites] = useState(initialInvites);
  const [callLinkId, setCallLinkId] = useState(
    verifiedCallLinks[0]?.id ?? "",
  );
  const [kind, setKind] = useState(CallKind.Intro);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleMint() {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await createLeadBookingInvite({
      organizationId,
      leadId,
      callLinkId,
      kind,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setInvites([result.data, ...invites]);
    router.refresh();
  }

  async function handleRevoke(bookingInviteId: string) {
    const previousInvites = invites;
    setInvites(
      invites.map((invite) =>
        invite.bookingInviteId === bookingInviteId
          ? { ...invite, status: CallBookingInviteStatus.Revoked }
          : invite,
      ),
    );
    setErrorMessage(null);

    const result = await revokeLeadBookingInvite({
      organizationId,
      bookingInviteId,
    });
    if (!result.ok) {
      setInvites(previousInvites);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      {verifiedCallLinks.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No Cal.com link has proven it carries the booking question yet. Verify
          one in workspace settings and it becomes sendable here.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={callLinkId} onValueChange={setCallLinkId}>
              <SelectTrigger className="cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {verifiedCallLinks.map((callLink) => (
                  <SelectItem
                    key={callLink.id}
                    value={callLink.id}
                    className="cursor-pointer"
                  >
                    {callLink.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={kind}
              onValueChange={(value) => setKind(value as CallKind)}
            >
              <SelectTrigger className="cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.values(CallKind).map((option) => (
                  <SelectItem
                    key={option}
                    value={option}
                    className="cursor-pointer"
                  >
                    {CALL_KIND_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={isBusy || callLinkId === ""}
            className="w-fit cursor-pointer"
            onClick={handleMint}
          >
            <LinkSimple />
            Create booking link
          </Button>
        </div>
      )}

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {invites.length === 0 ? null : (
        <ul className="divide-border divide-y border-t">
          {invites.map((invite) => (
            <BookingInviteRow
              key={invite.bookingInviteId}
              invite={invite}
              isBusy={isBusy}
              onRevoke={() => handleRevoke(invite.bookingInviteId)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
