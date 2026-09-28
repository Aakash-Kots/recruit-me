"use client";

import { PaperPlaneTilt, Warning } from "@phosphor-icons/react";
import { addDays } from "date-fns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  issueRoleCandidateAssessment,
  sendSearchAssessment,
} from "@/app/org/[orgSlug]/actions";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import {
  ASSESSMENT_FORMAT_LABELS,
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  AssessmentFormat,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { resolveStartBy } from "@/lib/helpers/assessments/resolve-start-by";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { toDateTimeLocalValue } from "@/lib/helpers/common/to-date-time-local-value";
import type { IssueAssessmentRoleCandidateOption } from "@/lib/types/candidates";
import type { SearchAssessmentSent } from "@/lib/types/role-candidates";
import type {
  RoleAssessmentSummary,
  SendAssessmentRoleOption,
} from "@/lib/types/roles";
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
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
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

type IssueAssessmentFormBaseProps = {
  organizationId: string;
  trigger: IssueAssessmentTrigger;
  /** Preselects an assessment, as a grid cell does for its own column. */
  initialRoleAssessmentId?: string;
};

type IssueToRoleCandidateProps = IssueAssessmentFormBaseProps & {
  targetKind: IssueAssessmentTargetKind.RoleCandidate;
  /** The candidate's active role candidates; the first is chosen unless the sender picks another. */
  roleCandidates: IssueAssessmentRoleCandidateOption[];
};

type SendToRoleProps = IssueAssessmentFormBaseProps & {
  targetKind: IssueAssessmentTargetKind.Role;
  candidateProfileId: string;
  /** Open roles; the first is chosen unless the sender picks another. */
  roles: SendAssessmentRoleOption[];
  /** Called with the role candidate the assessment went to, which may have just been created. */
  onSent: (sent: SearchAssessmentSent) => void;
};

type IssueAssessmentFormProps = IssueToRoleCandidateProps | SendToRoleProps;

/** A role candidate or a role, normalised so the pickers treat both alike. */
type IssueAssessmentTargetOption = {
  id: string;
  roleName: string;
  roleAssessments: RoleAssessmentSummary[];
};

// Takes button props because the dialog trigger slots its handlers onto it.
type IssueAssessmentOpenerProps = React.ComponentProps<"button"> & {
  trigger: IssueAssessmentTrigger;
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
/* Constants */
// /////////////////////////////////////////////

const TRIGGER_LABELS: Record<IssueAssessmentTrigger, string> = {
  [IssueAssessmentTrigger.Primary]: "Issue assessment",
  [IssueAssessmentTrigger.Outline]: "Send assessment",
  [IssueAssessmentTrigger.Inline]: "Send",
  [IssueAssessmentTrigger.HeaderIcon]: "Issue assessment",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A target whose role gives out no active assessment has nothing to pick, so it
// is left out rather than offered with an empty list.
function toTargetOptions(
  props: IssueAssessmentFormProps,
): IssueAssessmentTargetOption[] {
  const options =
    props.targetKind === IssueAssessmentTargetKind.RoleCandidate
      ? props.roleCandidates.map((roleCandidate) => ({
          id: roleCandidate.roleCandidateId,
          roleName: roleCandidate.roleName,
          roleAssessments: roleCandidate.roleAssessments,
        }))
      : props.roles.map((role) => ({
          id: role.id,
          roleName: role.name,
          roleAssessments: role.roleAssessments,
        }));
  return options.filter((option) => option.roleAssessments.length > 0);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The control that opens the dialog, weighted for where it sits. */
function IssueAssessmentOpener({ trigger, ...props }: IssueAssessmentOpenerProps) {
  if (trigger === IssueAssessmentTrigger.HeaderIcon) {
    return (
      <GlassIconButton
        {...props}
        variant={GlassIconButtonVariant.Primary}
        label={TRIGGER_LABELS[trigger]}
      >
        <PaperPlaneTilt aria-hidden />
      </GlassIconButton>
    );
  }

  if (trigger === IssueAssessmentTrigger.Inline) {
    return (
      <Button {...props} type="button" variant="ghost" size="xs" className="cursor-pointer">
        <PaperPlaneTilt aria-hidden />
        {TRIGGER_LABELS[trigger]}
      </Button>
    );
  }

  if (trigger === IssueAssessmentTrigger.Outline) {
    return (
      <Button
        {...props}
        type="button"
        variant="outline"
        size="sm"
        className="w-fit cursor-pointer"
      >
        <PaperPlaneTilt aria-hidden />
        {TRIGGER_LABELS[trigger]}
      </Button>
    );
  }

  return (
    <PrimaryCtaButton {...props} type="button" className="w-fit cursor-pointer">
      <PaperPlaneTilt aria-hidden />
      {TRIGGER_LABELS[trigger]}
    </PrimaryCtaButton>
  );
}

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
// chosen assessment's deadline at acceptance, which is the common case; a timed
// one has none. The role picker only shows when there is more than one to pick.
/** Send one of a role's assessments to a candidate, opening a dialog to pick which. */
export function IssueAssessmentForm(props: IssueAssessmentFormProps) {
  const { organizationId, trigger, initialRoleAssessmentId = "" } = props;
  const router = useRouter();
  const timeZone = useLocalTimeZone();
  const targets = toTargetOptions(props);
  const [isOpen, setIsOpen] = useState(false);
  const [targetId, setTargetId] = useState(targets[0]?.id ?? "");
  const [roleAssessmentId, setRoleAssessmentId] = useState(initialRoleAssessmentId);
  const [dueAtLocal, setDueAtLocal] = useState("");
  const [invitationExpiresAtLocal, setInvitationExpiresAtLocal] = useState("");
  const [invitationMinLocal, setInvitationMinLocal] = useState("");
  const [invitationMaxLocal, setInvitationMaxLocal] = useState("");
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const roleAssessments =
    targets.find((target) => target.id === targetId)?.roleAssessments ?? [];
  const selectedSettings = roleAssessments.find(
    (entry) => entry.id === roleAssessmentId,
  )?.settings;
  const timedLimitMinutes =
    selectedSettings?.format === AssessmentFormat.Timed
      ? selectedSettings.timeLimitMinutes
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

  // An assessment picked for one role may not be on the next, so the pick resets.
  function handleTargetChange(nextTargetId: string) {
    setTargetId(nextTargetId);
    setRoleAssessmentId("");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (
      targetId === "" ||
      roleAssessmentId === "" ||
      invitationExpiresAtLocal === "" ||
      timeZone === null
    ) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const deadlines = {
      organizationId,
      roleAssessmentId,
      dueAt:
        timedLimitMinutes !== null || dueAtLocal === ""
          ? null
          : new Date(dueAtLocal).toISOString(),
      invitationExpiresAt: new Date(invitationExpiresAtLocal).toISOString(),
      timeZone,
    };

    // The action rejects, rather than returning !ok, when the request never
    // reaches the server; without the catch the button would stay "Issuing…".
    try {
      if (props.targetKind === IssueAssessmentTargetKind.RoleCandidate) {
        const result = await issueRoleCandidateAssessment({ ...deadlines, roleCandidateId: targetId });
        if (!result.ok) {
          setErrorMessage(result.error.message);
          return;
        }
        router.refresh();
      } else {
        const result = await sendSearchAssessment({
          ...deadlines,
          candidateProfileId: props.candidateProfileId,
        });
        if (!result.ok) {
          setErrorMessage(result.error.message);
          return;
        }
        props.onSent(result.data);
      }
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
      return;
    } finally {
      setIsSubmitting(false);
    }

    setIsOpen(false);
    setRoleAssessmentId(initialRoleAssessmentId);
    setDueAtLocal("");
    setInvitationExpiresAtLocal("");
    setInvitationMinLocal("");
    setInvitationMaxLocal("");
  }

  if (targets.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        Add an active assessment to the role to issue one.
      </p>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <IssueAssessmentOpener trigger={trigger} />
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Issue an assessment</DialogTitle>
            <DialogDescription>
              The candidate is invited to build the assessment. A private repository
              is created once they accept.
            </DialogDescription>
          </DialogHeader>

          {targets.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="assessment-target">Role</Label>
              <Select value={targetId} onValueChange={handleTargetChange}>
                <SelectTrigger id="assessment-target" className="cursor-pointer">
                  <SelectValue placeholder="Choose a role" />
                </SelectTrigger>
                <SelectContent>
                  {targets.map((target) => (
                    <SelectItem
                      key={target.id}
                      value={target.id}
                      className="cursor-pointer"
                    >
                      {target.roleName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assessment-role-assessment">Assessment</Label>
            <Select value={roleAssessmentId} onValueChange={setRoleAssessmentId}>
              <SelectTrigger id="assessment-role-assessment" className="cursor-pointer">
                <SelectValue placeholder="Choose an assessment" />
              </SelectTrigger>
              <SelectContent>
                {roleAssessments.map((entry) => (
                  <SelectItem
                    key={entry.id}
                    value={entry.id}
                    className="cursor-pointer"
                  >
                    {entry.title}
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

          {timedLimitMinutes !== null && selectedSettings ? (
            <StartByPreview
              timeLimitMinutes={timedLimitMinutes}
              startWindowHours={selectedSettings.startWindowHours}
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
            <PrimaryCtaButton
              type="submit"
              className="cursor-pointer"
              disabled={
                isSubmitting ||
                targetId === "" ||
                roleAssessmentId === "" ||
                invitationExpiresAtLocal === "" ||
                timeZone === null
              }
            >
              {isSubmitting ? "Issuing…" : "Issue assessment"}
            </PrimaryCtaButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
