"use client";

import { ArrowSquareOut, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { closeLeadCall } from "@/app/org/[orgSlug]/actions";
import { CallForm } from "@/app/org/[orgSlug]/leads/[leadId]/components/call-form";
import { CompleteCallForm } from "@/app/org/[orgSlug]/leads/[leadId]/components/complete-call-form";
import { CALL_KIND_LABELS, CALL_STATUS_LABELS } from "@/lib/constants/calls";
import {
  CallBookingSource,
  CallCardForm,
  CallFormMode,
  CallStatus,
} from "@/lib/enums/calls";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CallView } from "@/lib/types/calls";
import type { LeadCallControls } from "@/lib/types/leads";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallCardProps = {
  call: CallView;
  /** Still ahead, so the link is worth putting in front of the reader. */
  isUpcoming: boolean;
  controls: LeadCallControls;
};

type CancelCallDialogProps = {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CancelCallDialog({
  isOpen,
  onCancel,
  onConfirm,
}: CancelCallDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Call this off?</DialogTitle>
          <DialogDescription>
            It stays on the timeline as cancelled, and it stops showing up for
            the candidate. Nobody is told, so tell them.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            onClick={onConfirm}
          >
            Cancel the call
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One call on the timeline, with whatever it still needs doing to it. */
export function CallCard({ call, isUpcoming, controls }: CallCardProps) {
  const router = useRouter();
  const [openForm, setOpenForm] = useState(CallCardForm.None);
  const [isCancelling, setIsCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cal.com owns the time and the URL on a call it booked: editing either here
  // would be overwritten by the next delivery, so the service refuses it and
  // the button is not offered rather than failing under the reader's hands.
  const isManagedExternally = call.bookingSource === CallBookingSource.CalCom;

  const crew =
    call.participants.length === 0
      ? "Nobody from the workspace"
      : call.participants.map((participant) => participant.name).join(", ");

  async function handleConfirmCancel() {
    setIsCancelling(false);
    setErrorMessage(null);

    const result = await closeLeadCall({
      organizationId: controls.organizationId,
      callId: call.callId,
    });
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="border-border flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{CALL_KIND_LABELS[call.kind]}</span>
        <Badge
          variant={call.status === CallStatus.Scheduled ? "secondary" : "outline"}
        >
          {CALL_STATUS_LABELS[call.status]}
        </Badge>
      </div>

      <span className="text-muted-foreground font-mono text-xs">
        <LocalDateTime value={call.scheduledAt} /> ·{" "}
        {pluralize(call.durationMinutes, "minute")} · {crew}
      </span>

      {isUpcoming ? (
        <a
          href={call.meetingUrl}
          target="_blank"
          rel="noreferrer"
          className="text-primary flex w-fit cursor-pointer items-center gap-1.5 text-xs hover:underline"
        >
          <ArrowSquareOut aria-hidden className="size-3.5" />
          Join
        </a>
      ) : null}

      {call.summary === null ? null : (
        <p className="text-sm whitespace-pre-wrap">{call.summary}</p>
      )}

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {call.status !== CallStatus.Scheduled ? null : (
        <>
          {openForm === CallCardForm.None ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="cursor-pointer"
                onClick={() => setOpenForm(CallCardForm.Complete)}
              >
                Close it out
              </Button>
              {isManagedExternally ? (
                <span className="text-muted-foreground text-xs">
                  Move it in Cal.com — it lands back here.
                </span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="cursor-pointer"
                  onClick={() => setOpenForm(CallCardForm.Reschedule)}
                >
                  Reschedule
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="cursor-pointer"
                onClick={() => setIsCancelling(true)}
              >
                Call off
              </Button>
            </div>
          ) : null}

          {openForm === CallCardForm.Reschedule ? (
            <CallForm
              mode={CallFormMode.Edit}
              organizationId={controls.organizationId}
              call={call}
              callLinks={controls.callLinks}
              members={controls.members}
              onClose={() => setOpenForm(CallCardForm.None)}
            />
          ) : null}

          {openForm === CallCardForm.Complete ? (
            <CompleteCallForm
              organizationId={controls.organizationId}
              callId={call.callId}
              stages={controls.stages}
              onClose={() => setOpenForm(CallCardForm.None)}
            />
          ) : null}
        </>
      )}

      <CancelCallDialog
        isOpen={isCancelling}
        onCancel={() => setIsCancelling(false)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
