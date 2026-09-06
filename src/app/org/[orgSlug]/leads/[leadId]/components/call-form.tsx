"use client";

import { CaretDown, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  rescheduleLeadCall,
  scheduleLeadCall,
} from "@/app/org/[orgSlug]/actions";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import {
  CALL_DEFAULT_DURATION_MINUTES,
  CALL_DURATION_OPTIONS,
  CALL_KIND_LABELS,
  CALL_URL_MAX_CHARACTERS,
} from "@/lib/constants/calls";
import { CallFormMode, CallKind } from "@/lib/enums/calls";
import { isBookingLink } from "@/lib/helpers/calls/is-booking-link";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toDateTimeLocalValue } from "@/lib/helpers/common/to-date-time-local-value";
import type { CallLinkSummary, CallView } from "@/lib/types/calls";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallFormProps = {
  organizationId: string;
  callLinks: CallLinkSummary[];
  members: WorkspaceMemberRow[];
} & (
  | { mode: CallFormMode.Create; leadId: string }
  | { mode: CallFormMode.Edit; call: CallView; onClose: () => void }
);

type ParticipantPickerProps = {
  members: WorkspaceMemberRow[];
  selectedUserIds: string[];
  /** Booking puts you on the call whether or not you tick yourself. */
  includesViewer: boolean;
  isBusy: boolean;
  onToggle: (userId: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ParticipantPicker({
  members,
  selectedUserIds,
  includesViewer,
  isBusy,
  onToggle,
}: ParticipantPickerProps) {
  const label = includesViewer
    ? `You${selectedUserIds.length === 0 ? "" : ` and ${pluralize(selectedUserIds.length, "other")}`}`
    : `${pluralize(selectedUserIds.length, "person")} on it`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={isBusy}
          className="w-full cursor-pointer justify-between font-normal"
        >
          {label}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {members.map((entry) => (
          <DropdownMenuCheckboxItem
            key={entry.userId}
            checked={selectedUserIds.includes(entry.userId)}
            className="cursor-pointer"
            onCheckedChange={() => onToggle(entry.userId)}
            onSelect={(event) => event.preventDefault()}
          >
            {entry.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One form for booking and for moving: both answer the same six questions, and
// a second component would only be the first one with the verbs swapped.
/** Books a call against a lead, or rewrites one that is still scheduled. */
export function CallForm(props: CallFormProps) {
  const { organizationId, callLinks, members } = props;
  const existing = props.mode === CallFormMode.Edit ? props.call : null;
  const router = useRouter();
  const timeZone = useLocalTimeZone();

  const [kind, setKind] = useState(existing?.kind ?? CallKind.Intro);
  const [scheduledAtLocal, setScheduledAtLocal] = useState(
    existing === null ? "" : toDateTimeLocalValue(existing.scheduledAt),
  );
  const [durationMinutes, setDurationMinutes] = useState(
    existing?.durationMinutes ?? CALL_DEFAULT_DURATION_MINUTES,
  );
  // An existing call starts on its own URL rather than on the link it came
  // from: the saved link may have been rewritten since, and the candidate was
  // sent this one.
  const [isPastingLink, setIsPastingLink] = useState(
    existing !== null || callLinks.length === 0,
  );
  const [callLinkId, setCallLinkId] = useState(
    (callLinks.find((link) => link.isDefault) ?? callLinks[0])?.id ?? "",
  );
  const [meetingUrl, setMeetingUrl] = useState(existing?.meetingUrl ?? "");
  const [participantUserIds, setParticipantUserIds] = useState<string[]>(
    existing?.participants.map((participant) => participant.userId) ?? [],
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedLink = callLinks.find((link) => link.id === callLinkId);
  const isSubmittable =
    scheduledAtLocal !== "" &&
    (isPastingLink ? meetingUrl.trim() !== "" : callLinkId !== "");

  function handleToggleParticipant(userId: string) {
    setParticipantUserIds(
      participantUserIds.includes(userId)
        ? participantUserIds.filter((entry) => entry !== userId)
        : [...participantUserIds, userId],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSubmittable) return;

    setIsBusy(true);
    setErrorMessage(null);

    // The input holds a wall clock in the reader's zone; the instant it names
    // is what crosses the wire, so nobody has to guess whose 2pm it was.
    const details = {
      organizationId,
      kind,
      scheduledAtIso: new Date(scheduledAtLocal).toISOString(),
      durationMinutes,
      callLinkId: isPastingLink ? null : callLinkId,
      meetingUrl: isPastingLink ? meetingUrl.trim() : null,
      participantUserIds,
    };
    const result =
      props.mode === CallFormMode.Create
        ? await scheduleLeadCall({ ...details, leadId: props.leadId })
        : await rescheduleLeadCall({ ...details, callId: props.call.callId });

    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    if (props.mode === CallFormMode.Edit) props.onClose();
    else setScheduledAtLocal("");
    router.refresh();
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-kind">Kind</Label>
          <Select
            value={kind}
            onValueChange={(value) => setKind(value as CallKind)}
          >
            <SelectTrigger id="call-kind" className="cursor-pointer">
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

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-duration">Length</Label>
          <Select
            value={String(durationMinutes)}
            onValueChange={(value) => setDurationMinutes(Number(value))}
          >
            <SelectTrigger id="call-duration" className="cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CALL_DURATION_OPTIONS.map((option) => (
                <SelectItem
                  key={option}
                  value={String(option)}
                  className="cursor-pointer"
                >
                  {option} minutes
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-scheduled-at">Starts</Label>
          <Input
            id="call-scheduled-at"
            type="datetime-local"
            value={scheduledAtLocal}
            className="cursor-pointer"
            onChange={(event) => setScheduledAtLocal(event.target.value)}
          />
          <span className="text-muted-foreground text-xs">
            {timeZone === null ? "In your own time zone" : `In ${timeZone}`}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-participants">Who is on it</Label>
          <ParticipantPicker
            members={members}
            selectedUserIds={participantUserIds}
            includesViewer={props.mode === CallFormMode.Create}
            isBusy={isBusy}
            onToggle={handleToggleParticipant}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {callLinks.length === 0 ? null : (
          <div className="flex items-center gap-2">
            <Switch
              id="call-paste-link"
              checked={isPastingLink}
              className="cursor-pointer"
              onCheckedChange={setIsPastingLink}
            />
            <Label htmlFor="call-paste-link" className="cursor-pointer">
              Paste a one-off link
            </Label>
          </div>
        )}

        {isPastingLink ? (
          <Input
            aria-label="Meeting link"
            placeholder="https://…"
            value={meetingUrl}
            maxLength={CALL_URL_MAX_CHARACTERS}
            onChange={(event) => setMeetingUrl(event.target.value)}
          />
        ) : (
          <Select value={callLinkId} onValueChange={setCallLinkId}>
            <SelectTrigger aria-label="Saved link" className="cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {callLinks.map((link) => (
                <SelectItem
                  key={link.id}
                  value={link.id}
                  className="cursor-pointer"
                >
                  {link.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {selectedLink && !isPastingLink && isBookingLink(selectedLink.kind) ? (
          <p className="text-muted-foreground text-xs">
            This is a booking page, so the candidate picks the slot. Put the
            time they choose in here afterwards.
          </p>
        ) : null}
      </div>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        {props.mode === CallFormMode.Create ? (
          <p className="text-muted-foreground text-xs">
            Scheduling this is what tells the candidate a workspace is talking
            to them: they see the time and the link, and nothing else.
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={isBusy || !isSubmittable}
            className="cursor-pointer"
          >
            {props.mode === CallFormMode.Create ? "Schedule call" : "Save"}
          </Button>
          {props.mode === CallFormMode.Edit ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="cursor-pointer"
              onClick={props.onClose}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
