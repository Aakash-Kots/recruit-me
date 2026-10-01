"use client";

import {
  CheckCircle,
  PaperPlaneTilt,
  Plus,
  Warning,
  X,
} from "@phosphor-icons/react";
import { addDays } from "date-fns";
import { useState } from "react";
import {
  issueRoleCandidateAssessment,
  sendSearchAssessment,
} from "@/app/org/[orgSlug]/actions";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import {
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_EXPIRY_PRESET_DAYS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  AssessmentFormat,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { CtaTextButtonVariant } from "@/lib/enums/cta-text-button";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toDateTimeLocalValue } from "@/lib/helpers/common/to-date-time-local-value";
import type { IssueAssessmentRoleCandidateOption } from "@/lib/types/candidates";
import type { SearchAssessmentSent } from "@/lib/types/role-candidates";
import type {
  RoleAssessmentSummary,
  SendAssessmentRoleOption,
} from "@/lib/types/roles";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { CtaTextButton } from "@/shared-components/cta-text-button";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { SegmentedControl } from "@/shared-components/segmented-control";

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

type FieldHeadingProps = {
  children: React.ReactNode;
};

type AssessmentOptionListProps = {
  roleAssessments: RoleAssessmentSummary[];
  value: string;
  onValueChange: (roleAssessmentId: string) => void;
};

type InvitationExpiryFieldProps = {
  expiryDays: number;
  onExpiryDaysChange: (days: number) => void;
  /** When the dialog opened, which the preview counts from; null before then. */
  openedAt: Date | null;
  timeZone: string | null;
};

type DueDateFieldProps = {
  isShown: boolean;
  onIsShownChange: (isShown: boolean) => void;
  valueLocal: string;
  onValueChange: (valueLocal: string) => void;
  /** No earlier than the invitation's expiry, which the server also enforces. */
  minLocal: string;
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
  [IssueAssessmentTrigger.RowIcon]: "Send assessment",
};

const EXPIRY_OPTIONS: SegmentedControlOption<string>[] =
  ASSESSMENT_INVITATION_EXPIRY_PRESET_DAYS.map((days) => ({
    value: String(days),
    label: pluralize(days, "day"),
  }));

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

// A lone assessment needs no choosing, so it starts picked.
function pickDefaultRoleAssessmentId(
  roleAssessments: RoleAssessmentSummary[],
): string {
  return roleAssessments.length === 1 ? (roleAssessments[0]?.id ?? "") : "";
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The control that opens the dialog, weighted for where it sits. */
function IssueAssessmentOpener({
  trigger,
  ...props
}: IssueAssessmentOpenerProps) {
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

  if (trigger === IssueAssessmentTrigger.RowIcon) {
    return (
      <Button
        {...props}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={TRIGGER_LABELS[trigger]}
        title={TRIGGER_LABELS[trigger]}
        className="size-7 cursor-pointer"
      >
        <PaperPlaneTilt aria-hidden />
      </Button>
    );
  }

  if (trigger === IssueAssessmentTrigger.Inline) {
    return (
      <Button
        {...props}
        type="button"
        variant="ghost"
        size="xs"
        className="cursor-pointer"
      >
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

function FieldHeading({ children }: FieldHeadingProps) {
  return (
    <span className="text-muted-foreground text-xs font-medium">
      {children}
    </span>
  );
}

// A single toggle group lets its pick be clicked off; an empty value is ignored
// so a chosen assessment stays chosen.
function AssessmentOptionList({
  roleAssessments,
  value,
  onValueChange,
}: AssessmentOptionListProps) {
  return (
    <ToggleGroup
      type="single"
      orientation="vertical"
      spacing={2}
      value={value}
      onValueChange={(next) => {
        if (next !== "") onValueChange(next);
      }}
      aria-label="Assessment"
      className="w-full flex-col items-stretch"
    >
      {roleAssessments.map((entry) => (
        <ToggleGroupItem
          key={entry.id}
          value={entry.id}
          className="border-border hover:bg-accent/40 data-[state=on]:border-primary data-[state=on]:bg-primary/5 group h-auto w-full cursor-pointer justify-between gap-3 rounded-xl border px-4 py-3 text-left"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-foreground truncate text-sm font-medium">
              {entry.title}
            </span>
            <span className="text-muted-foreground truncate text-xs font-normal">
              {describeAssessmentTimeBudget(entry.settings).join(" · ")}
            </span>
          </span>
          <CheckCircle
            aria-hidden
            weight="fill"
            className="text-primary size-5 shrink-0 opacity-0 transition-opacity group-data-[state=on]:opacity-100"
          />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// Rounds the same way the server does, so the date shown is the one stored.
function InvitationExpiryField({
  expiryDays,
  onExpiryDaysChange,
  openedAt,
  timeZone,
}: InvitationExpiryFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <FieldHeading>Invite expires in</FieldHeading>
      <SegmentedControl
        selection={SegmentedControlSelection.Single}
        options={EXPIRY_OPTIONS}
        value={String(expiryDays)}
        onValueChange={(next) => onExpiryDaysChange(Number(next))}
        ariaLabel="Invite expires in"
        size={SegmentedControlSize.Sm}
        isFullWidth
      />
      {openedAt === null || timeZone === null ? null : (
        <span className="text-muted-foreground text-xs">
          {formatDateTime({
            value: roundUpToZonedHour({
              instant: addDays(openedAt, expiryDays),
              timeZone,
            }),
            timeZone,
          })}
        </span>
      )}
    </div>
  );
}

// Most sends leave the due date to the assessment's own deadline, so the field
// stays folded away until asked for.
function DueDateField({
  isShown,
  onIsShownChange,
  valueLocal,
  onValueChange,
  minLocal,
  timeZone,
}: DueDateFieldProps) {
  if (!isShown) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="text-muted-foreground w-fit cursor-pointer"
        onClick={() => onIsShownChange(true)}
      >
        <Plus aria-hidden />
        Add a due date
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <FieldHeading>Due by</FieldHeading>
      <div className="flex items-center gap-2">
        <Input
          type="datetime-local"
          aria-label="Due by"
          value={valueLocal}
          min={minLocal}
          className="cursor-pointer"
          onChange={(event) => onValueChange(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Remove due date"
          className="size-8 shrink-0 cursor-pointer"
          onClick={() => {
            onValueChange("");
            onIsShownChange(false);
          }}
        >
          <X aria-hidden />
        </Button>
      </div>
      {valueLocal === "" || timeZone === null ? null : (
        <span className="text-muted-foreground text-xs">
          {formatDateTime({
            value: roundUpToZonedHour({
              instant: new Date(valueLocal),
              timeZone,
            }),
            timeZone,
          })}
        </span>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Left without a due date, provisioning derives one from the chosen assessment's
// deadline at acceptance; a timed one has none. The expiry is counted from the
// moment of sending, so a dialog left open can't drift outside the allowed window.
/** Send one of a role's assessments to a candidate, opening a dialog to pick which. */
export function IssueAssessmentForm(props: IssueAssessmentFormProps) {
  const { organizationId, trigger, initialRoleAssessmentId } = props;
  const timeZone = useLocalTimeZone();
  const targets = toTargetOptions(props);
  const firstTarget = targets[0];
  const defaultRoleAssessmentId =
    initialRoleAssessmentId ??
    pickDefaultRoleAssessmentId(firstTarget?.roleAssessments ?? []);
  const [isOpen, setIsOpen] = useState(false);
  const [targetId, setTargetId] = useState(firstTarget?.id ?? "");
  const [roleAssessmentId, setRoleAssessmentId] = useState(
    defaultRoleAssessmentId,
  );
  const [expiryDays, setExpiryDays] = useState<number>(
    ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  );
  const [isDueDateShown, setIsDueDateShown] = useState(false);
  const [dueAtLocal, setDueAtLocal] = useState("");
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const roleAssessments =
    targets.find((target) => target.id === targetId)?.roleAssessments ?? [];
  const isTimed =
    roleAssessments.find((entry) => entry.id === roleAssessmentId)?.settings
      .format === AssessmentFormat.Timed;
  const canSubmit =
    !isSubmitting &&
    targetId !== "" &&
    roleAssessmentId !== "" &&
    timeZone !== null;

  // The clock is read once, as the dialog opens, so re-renders stay pure.
  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (open) setOpenedAt(new Date());
  }

  // An assessment picked for one role may not be on the next, so the pick resets.
  function handleTargetChange(nextTargetId: string) {
    setTargetId(nextTargetId);
    setRoleAssessmentId(
      pickDefaultRoleAssessmentId(
        targets.find((target) => target.id === nextTargetId)?.roleAssessments ??
          [],
      ),
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const deadlines = {
      organizationId,
      roleAssessmentId,
      dueAt:
        isTimed || dueAtLocal === ""
          ? null
          : new Date(dueAtLocal).toISOString(),
      invitationExpiresAt: addDays(new Date(), expiryDays).toISOString(),
      timeZone,
    };

    // The action rejects, rather than returning !ok, when the request never
    // reaches the server; without the catch the button would stay "Sending…".
    try {
      if (props.targetKind === IssueAssessmentTargetKind.RoleCandidate) {
        const result = await issueRoleCandidateAssessment({
          ...deadlines,
          roleCandidateId: targetId,
        });
        if (!result.ok) {
          setErrorMessage(result.error.message);
          return;
        }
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
    setRoleAssessmentId(defaultRoleAssessmentId);
    setExpiryDays(ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS);
    setIsDueDateShown(false);
    setDueAtLocal("");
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

      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>Send an assessment</DialogTitle>
            <DialogDescription>
              A private repository is created once they accept.
            </DialogDescription>
          </DialogHeader>

          {targets.length > 1 ? (
            <div className="flex flex-col gap-2">
              <FieldHeading>Role</FieldHeading>
              <div className="overflow-x-auto">
                <SegmentedControl
                  selection={SegmentedControlSelection.Single}
                  options={targets.map((target) => ({
                    value: target.id,
                    label: target.roleName,
                  }))}
                  value={targetId}
                  onValueChange={handleTargetChange}
                  ariaLabel="Role"
                  size={SegmentedControlSize.Sm}
                />
              </div>
            </div>
          ) : null}

          <AssessmentOptionList
            roleAssessments={roleAssessments}
            value={roleAssessmentId}
            onValueChange={setRoleAssessmentId}
          />

          <InvitationExpiryField
            expiryDays={expiryDays}
            onExpiryDaysChange={setExpiryDays}
            openedAt={openedAt}
            timeZone={timeZone}
          />

          {isTimed ? null : (
            <DueDateField
              isShown={isDueDateShown}
              onIsShownChange={setIsDueDateShown}
              valueLocal={dueAtLocal}
              onValueChange={setDueAtLocal}
              minLocal={
                openedAt === null
                  ? ""
                  : toDateTimeLocalValue(addDays(openedAt, expiryDays))
              }
              timeZone={timeZone}
            />
          )}

          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <CtaTextButton
            variant={CtaTextButtonVariant.Primary}
            type="submit"
            className="w-full"
            disabled={!canSubmit}
          >
            {isSubmitting ? "Sending…" : "Send"}
          </CtaTextButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
