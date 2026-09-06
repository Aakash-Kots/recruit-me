"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  attachWorkspaceBooking,
  dismissWorkspaceBooking,
} from "@/app/org/[orgSlug]/actions";
import { CALL_KIND_LABELS } from "@/lib/constants/calls";
import { UNMATCHED_REASON_LABELS } from "@/lib/constants/integrations";
import { CallKind } from "@/lib/enums/calls";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { UnmatchedBookingRow } from "@/lib/types/integrations";
import type { LeadOption } from "@/lib/types/leads";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UnmatchedBookingsProps = {
  organizationId: string;
  bookings: UnmatchedBookingRow[];
  leadOptions: LeadOption[];
};

type UnmatchedBookingCardProps = {
  booking: UnmatchedBookingRow;
  leadOptions: LeadOption[];
  isBusy: boolean;
  onAttach: (input: AttachSelection) => void;
  onDismiss: () => void;
};

/** What the member picked before pressing attach. */
type AttachSelection = {
  leadId: string;
  kind: CallKind;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function UnmatchedBookingCard({
  booking,
  leadOptions,
  isBusy,
  onAttach,
  onDismiss,
}: UnmatchedBookingCardProps) {
  const [leadId, setLeadId] = useState(
    booking.suggestedLead?.leadId ?? leadOptions[0]?.leadId ?? "",
  );
  const [kind, setKind] = useState(CallKind.Intro);

  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {booking.attendeeName ?? "Someone"}
          <Badge variant="outline">
            {UNMATCHED_REASON_LABELS[booking.unmatchedReason]}
          </Badge>
        </span>
        <span className="text-muted-foreground truncate font-mono text-xs">
          {booking.attendeeEmail ?? "no email"} ·{" "}
          <LocalDateTime value={booking.startsAt} /> ·{" "}
          {pluralize(booking.durationMinutes, "minute")}
        </span>
      </div>

      {booking.suggestedLead === null ? null : (
        <span className="text-muted-foreground text-xs">
          The email matches {booking.suggestedLead.candidateName} in{" "}
          {booking.suggestedLead.pipelineName}. Nothing here verifies an email
          address, so check before attaching.
        </span>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Select value={leadId} onValueChange={setLeadId}>
          <SelectTrigger className="cursor-pointer">
            <SelectValue placeholder="Pick a lead" />
          </SelectTrigger>
          <SelectContent>
            {leadOptions.map((option) => (
              <SelectItem
                key={option.leadId}
                value={option.leadId}
                className="cursor-pointer"
              >
                {option.candidateName} · {option.pipelineName}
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

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={isBusy || leadId === ""}
          className="cursor-pointer"
          onClick={() => onAttach({ leadId, kind })}
        >
          Attach
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={isBusy}
          className="cursor-pointer"
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A member names the lead every time. Email is shown as a suggestion and never
// applied: nothing in this app verifies an address, and linked accounts are
// allowed to carry different ones.
/** The queue of bookings that arrived signed but named nobody. */
export function UnmatchedBookings({
  organizationId,
  bookings: initialBookings,
  leadOptions,
}: UnmatchedBookingsProps) {
  const router = useRouter();
  const [bookings, setBookings] = useState(initialBookings);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleAttach(
    unmatchedBookingId: string,
    selection: AttachSelection,
  ) {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await attachWorkspaceBooking({
      organizationId,
      unmatchedBookingId,
      leadId: selection.leadId,
      kind: selection.kind,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setBookings(
      bookings.filter(
        (booking) => booking.unmatchedBookingId !== unmatchedBookingId,
      ),
    );
    router.refresh();
  }

  async function handleDismiss(unmatchedBookingId: string) {
    const previousBookings = bookings;
    setBookings(
      bookings.filter(
        (booking) => booking.unmatchedBookingId !== unmatchedBookingId,
      ),
    );
    setErrorMessage(null);

    const result = await dismissWorkspaceBooking({
      organizationId,
      unmatchedBookingId,
    });
    if (!result.ok) {
      setBookings(previousBookings);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  if (bookings.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">Bookings with nobody on them</h2>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          <ul className="divide-y">
            {bookings.map((booking) => (
              <UnmatchedBookingCard
                key={booking.unmatchedBookingId}
                booking={booking}
                leadOptions={leadOptions}
                isBusy={isBusy}
                onAttach={(selection) =>
                  handleAttach(booking.unmatchedBookingId, selection)
                }
                onDismiss={() => handleDismiss(booking.unmatchedBookingId)}
              />
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
