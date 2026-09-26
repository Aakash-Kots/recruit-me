"use client";

import { PaperPlaneTilt, Warning } from "@phosphor-icons/react";
import { addDays } from "date-fns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { issueLeadAssessment } from "@/app/org/[orgSlug]/actions";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import {
  ASSESSMENT_FORMAT_LABELS,
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
} from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { resolveStartBy } from "@/lib/helpers/assessments/resolve-start-by";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { toDateTimeLocalValue } from "@/lib/helpers/common/to-date-time-local-value";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { IssueAssessmentLeadOption } from "@/lib/types/candidates";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueAssessmentFormProps = {
  organizationId: string;
  /** The candidate's active leads; the first is chosen unless the sender picks another. */
  leads: IssueAssessmentLeadOption[];
  /** The workspace's active briefs, the only ones that can be issued. */
  briefs: AssessmentBriefSummary[];
};

type DeadlinePreviewProps = {
  label: string;
  valueLocal: string;
  timeZone: string | null;
};

type StartByPreviewProps = {
  timeLimitMinutes: number;
  startWindowHours: number | null;
  /** When the dialog opened, standing in for the moment of acceptance. */
  acceptedAt: Date | null;
  invitationExpiresAtLocal: string;
  timeZone: string | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Rounds the same way the server does, so what a sender previews before
// sending matches what the invitation actually stores.
function DeadlinePreview({ label, valueLocal, timeZone }: DeadlinePreviewProps) {
  if (valueLocal === "" || timeZone === null) return null;

  return (
    <span className="text-muted-foreground text-xs">
      {label}{" "}
      {formatDateTime({
        value: roundUpToZonedHour({ instant: new Date(valueLocal), timeZone }),
        timeZone,
      })}
    </span>
  );
}

// Runs the same start-by rule accept does, so the sender sees what a candidate
// accepting right now would get.
function StartByPreview({
  timeLimitMinutes,
  startWindowHours,
  acceptedAt,
  invitationExpiresAtLocal,
  timeZone,
}: StartByPreviewProps) {
  if (acceptedAt === null || timeZone === null) return null;

  const startBy = resolveStartBy({
    acceptedAt,
    startWindowHours,
    invitationExpiresAt:
      invitationExpiresAtLocal === "" ? null : new Date(invitationExpiresAtLocal),
    timeZone,
  });

  return (
    <p className="text-muted-foreground text-xs text-pretty">
      {ASSESSMENT_FORMAT_LABELS[AssessmentFormat.Timed]} · {timeLimitMinutes}{" "}
      minutes. There&apos;s no due date: the clock starts when they press
      Start. If they accepted now, they&apos;d have until{" "}
      {formatDateTime({ value: startBy, timeZone })} to start.
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The due date is optional here: left blank, provisioning derives it from the
// chosen brief's deadline at acceptance, which is the common case; a timed brief
// has none. The role picker only shows when the candidate is in more than one.
/** Issue an active brief to one of a candidate's leads, opening a dialog to pick which. */
export function IssueAssessmentForm({
  organizationId,
  leads,
  briefs,
}: IssueAssessmentFormProps) {
  const router = useRouter();
  const timeZone = useLocalTimeZone();
  const [isOpen, setIsOpen] = useState(false);
  const [leadId, setLeadId] = useState(leads[0]?.leadId ?? "");
  const [briefId, setBriefId] = useState("");
  const [dueAtLocal, setDueAtLocal] = useState("");
  const [invitationExpiresAtLocal, setInvitationExpiresAtLocal] = useState("");
  const [invitationMinLocal, setInvitationMinLocal] = useState("");
  const [invitationMaxLocal, setInvitationMaxLocal] = useState("");
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedBrief = briefs.find((brief) => brief.id === briefId);
  const timedLimitMinutes =
    selectedBrief?.format === AssessmentFormat.Timed
      ? selectedBrief.timeLimitMinutes
      : null;

  // Bounds and the default are captured once, at the instant the dialog opens,
  // so every re-render stays pure rather than racing a ticking clock.
  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (!open) return;

    const now = new Date();
    setOpenedAt(now);
    setInvitationExpiresAtLocal(
      toDateTimeLocalValue(
        addDays(now, ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS),
      ),
    );
    setInvitationMinLocal(
      toDateTimeLocalValue(addDays(now, ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS)),
    );
    setInvitationMaxLocal(
      toDateTimeLocalValue(addDays(now, ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS)),
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (
      leadId === "" ||
      briefId === "" ||
      invitationExpiresAtLocal === "" ||
      timeZone === null
    ) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await issueLeadAssessment({
      organizationId,
      leadId,
      briefId,
      dueAt:
        timedLimitMinutes !== null || dueAtLocal === ""
          ? null
          : new Date(dueAtLocal).toISOString(),
      invitationExpiresAt: new Date(invitationExpiresAtLocal).toISOString(),
      timeZone,
    });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsOpen(false);
    setBriefId("");
    setDueAtLocal("");
    setInvitationExpiresAtLocal("");
    setInvitationMinLocal("");
    setInvitationMaxLocal("");
    router.refresh();
  }

  if (briefs.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        Publish a brief to issue an assessment.
      </p>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" className="w-fit cursor-pointer">
          <PaperPlaneTilt aria-hidden />
          Issue assessment
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Issue an assessment</DialogTitle>
            <DialogDescription>
              The candidate is invited to build the brief. A private repository
              is created once they accept.
            </DialogDescription>
          </DialogHeader>

          {leads.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="assessment-lead">Role</Label>
              <Select value={leadId} onValueChange={setLeadId}>
                <SelectTrigger id="assessment-lead" className="cursor-pointer">
                  <SelectValue placeholder="Choose a role" />
                </SelectTrigger>
                <SelectContent>
                  {leads.map((lead) => (
                    <SelectItem
                      key={lead.leadId}
                      value={lead.leadId}
                      className="cursor-pointer"
                    >
                      {lead.roleName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assessment-brief">Brief</Label>
            <Select value={briefId} onValueChange={setBriefId}>
              <SelectTrigger id="assessment-brief" className="cursor-pointer">
                <SelectValue placeholder="Choose a brief" />
              </SelectTrigger>
              <SelectContent>
                {briefs.map((brief) => (
                  <SelectItem
                    key={brief.id}
                    value={brief.id}
                    className="cursor-pointer"
                  >
                    {brief.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assessment-invitation-expires">
              Invitation expires by
            </Label>
            <Input
              id="assessment-invitation-expires"
              type="datetime-local"
              required
              value={invitationExpiresAtLocal}
              min={invitationMinLocal}
              max={invitationMaxLocal}
              className="cursor-pointer"
              onChange={(event) =>
                setInvitationExpiresAtLocal(event.target.value)
              }
            />
            <DeadlinePreview
              label="Expires"
              valueLocal={invitationExpiresAtLocal}
              timeZone={timeZone}
            />
          </div>

          {timedLimitMinutes !== null && selectedBrief ? (
            <StartByPreview
              timeLimitMinutes={timedLimitMinutes}
              startWindowHours={selectedBrief.startWindowHours}
              acceptedAt={openedAt}
              invitationExpiresAtLocal={invitationExpiresAtLocal}
              timeZone={timeZone}
            />
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="assessment-due">Due date (optional)</Label>
              <Input
                id="assessment-due"
                type="datetime-local"
                value={dueAtLocal}
                min={invitationExpiresAtLocal}
                className="cursor-pointer"
                onChange={(event) => setDueAtLocal(event.target.value)}
              />
              <DeadlinePreview
                label="Due"
                valueLocal={dueAtLocal}
                timeZone={timeZone}
              />
            </div>
          )}

          <span className="text-muted-foreground text-xs">
            {timeZone === null ? null : `Times are in ${timeZone}`}
          </span>

          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="submit"
              className="cursor-pointer"
              disabled={
                isSubmitting ||
                leadId === "" ||
                briefId === "" ||
                invitationExpiresAtLocal === "" ||
                timeZone === null
              }
            >
              {isSubmitting ? "Issuing…" : "Issue assessment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
