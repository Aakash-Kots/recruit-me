"use client";

import type { ReactNode } from "react";
import {
  ArrowRight,
  CaretRight,
  CheckCircle,
  CircleNotch,
  FilePlus,
  Flag,
  HourglassSimple,
  type Icon,
  Kanban,
  LinkBreak,
  NotePencil,
  PaperPlaneTilt,
  PencilLine,
  PencilSimple,
  Prohibit,
  Rocket,
  SealCheck,
  UserPlus,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import { differenceInMinutes } from "date-fns";
import Link from "next/link";
import {
  ActionDetails,
  ActionUpFront,
} from "@/app/org/[orgSlug]/copilot/components/copilot-action-fields";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { useNow } from "@/hooks/use-now";
import {
  COPILOT_ACTION_EXPIRY_SHOWN_UNDER_MINUTES,
  COPILOT_ROLE_ASSESSMENT_STATUS_VERBS,
  COPILOT_ROLE_CANDIDATE_STATUS_VERBS,
} from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_TERMINAL_STATUSES } from "@/lib/constants/role-candidates";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import {
  CopilotActionDecision,
  CopilotActionDisplayStatus,
  CopilotActionKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { cn } from "@/lib/helpers/common/cn";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { toCopilotActionCardCopy } from "@/lib/helpers/copilot/to-copilot-action-card-copy";
import { toCopilotActionDisplayStatus } from "@/lib/helpers/copilot/to-copilot-action-display-status";
import {
  buildOrgAssessmentRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
} from "@/lib/schemas";
import type {
  CopilotActionCardCopy,
  CopilotActionViewer,
} from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotActionCardProps = {
  action: CopilotActionView;
  viewer: CopilotActionViewer;
};

/** A Confirm button's label at rest and while its decision is in flight. */
type ConfirmLabel = {
  idle: string;
  busy: string;
};

/** Where a confirmed action's result lives, and what the link says. */
type OutcomeLink = {
  href: string;
  label: string;
};

type ActionCardHeaderProps = {
  preview: CopilotActionPreview;
  copy: CopilotActionCardCopy;
  isDestructive: boolean;
};

type ActionCardDetailsProps = {
  preview: CopilotActionPreview;
  summary: string;
};

type ExpiryHintProps = {
  /** Null before mount, or once the countdown sits in the tooltip instead. */
  expiresIn: string | null;
  children: ReactNode;
};

type ActionCardFooterProps = {
  action: CopilotActionView;
  displayStatus: CopilotActionDisplayStatus;
  viewer: CopilotActionViewer;
  /** A hiring decision or a cancellation, whose Confirm reads as destructive. */
  isDestructive: boolean;
  isHiringDecision: boolean;
  /** Null before mount, when no relative time is shown. */
  now: Date | null;
  timeZone: string | null;
};

type PendingControlsProps = {
  action: CopilotActionView;
  viewer: Extract<CopilotActionViewer, { access: CopilotThreadAccess.Author }>;
  isDestructive: boolean;
};

type AskAgainButtonProps = {
  preview: CopilotActionPreview;
  viewer: CopilotActionViewer;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACTION_ICONS: Record<CopilotActionKind, Icon> = {
  [CopilotActionKind.SetRoleCandidateStatus]: Flag,
  [CopilotActionKind.AddRoleCandidateNote]: NotePencil,
  [CopilotActionKind.CreateRole]: Kanban,
  [CopilotActionKind.ShortlistCandidate]: UserPlus,
  [CopilotActionKind.IssueAssessment]: PaperPlaneTilt,
  [CopilotActionKind.UpdateRole]: PencilSimple,
  [CopilotActionKind.CancelAssessment]: Prohibit,
  [CopilotActionKind.CompleteAssessment]: SealCheck,
  [CopilotActionKind.AddRoleAssessment]: FilePlus,
  [CopilotActionKind.RemoveRoleAssessment]: LinkBreak,
  [CopilotActionKind.UpdateRoleAssessment]: PencilLine,
  [CopilotActionKind.SetRoleAssessmentStatus]: Rocket,
};

// The button names the change it makes, so a Reject never reads as a bland
// Confirm; a status change takes its verb from the status it sets.
const CONFIRM_LABELS: Record<
  Exclude<
    CopilotActionKind,
    | CopilotActionKind.SetRoleCandidateStatus
    | CopilotActionKind.SetRoleAssessmentStatus
  >,
  ConfirmLabel
> = {
  [CopilotActionKind.AddRoleCandidateNote]: {
    idle: "Add note",
    busy: "Adding…",
  },
  [CopilotActionKind.CreateRole]: { idle: "Create", busy: "Creating…" },
  [CopilotActionKind.ShortlistCandidate]: {
    idle: "Shortlist",
    busy: "Shortlisting…",
  },
  [CopilotActionKind.IssueAssessment]: { idle: "Issue", busy: "Issuing…" },
  [CopilotActionKind.UpdateRole]: { idle: "Save", busy: "Saving…" },
  [CopilotActionKind.CancelAssessment]: {
    idle: "Cancel assessment",
    busy: "Cancelling…",
  },
  [CopilotActionKind.CompleteAssessment]: {
    idle: "Complete",
    busy: "Completing…",
  },
  [CopilotActionKind.AddRoleAssessment]: { idle: "Add draft", busy: "Adding…" },
  [CopilotActionKind.RemoveRoleAssessment]: {
    idle: "Remove",
    busy: "Removing…",
  },
  [CopilotActionKind.UpdateRoleAssessment]: { idle: "Save", busy: "Saving…" },
};

const ADD_ACTIVE_ROLE_ASSESSMENT_CONFIRM_LABEL: ConfirmLabel = {
  idle: "Add and publish",
  busy: "Adding…",
};

const ROLE_ASSESSMENT_STATUS_CONFIRM_LABELS: Record<
  RoleAssessmentStatus,
  ConfirmLabel
> = {
  [RoleAssessmentStatus.Active]: {
    idle: COPILOT_ROLE_ASSESSMENT_STATUS_VERBS[RoleAssessmentStatus.Active],
    busy: "Publishing…",
  },
  [RoleAssessmentStatus.Draft]: {
    idle: COPILOT_ROLE_ASSESSMENT_STATUS_VERBS[RoleAssessmentStatus.Draft],
    busy: "Moving…",
  },
  [RoleAssessmentStatus.Archived]: {
    idle: COPILOT_ROLE_ASSESSMENT_STATUS_VERBS[RoleAssessmentStatus.Archived],
    busy: "Archiving…",
  },
};

const ROLE_CANDIDATE_STATUS_CONFIRM_LABELS: Record<
  RoleCandidateStatus,
  ConfirmLabel
> = {
  [RoleCandidateStatus.Active]: {
    idle: COPILOT_ROLE_CANDIDATE_STATUS_VERBS[RoleCandidateStatus.Active],
    busy: "Reopening…",
  },
  [RoleCandidateStatus.Hired]: {
    idle: COPILOT_ROLE_CANDIDATE_STATUS_VERBS[RoleCandidateStatus.Hired],
    busy: "Hiring…",
  },
  [RoleCandidateStatus.Rejected]: {
    idle: COPILOT_ROLE_CANDIDATE_STATUS_VERBS[RoleCandidateStatus.Rejected],
    busy: "Rejecting…",
  },
  [RoleCandidateStatus.Withdrawn]: {
    idle: COPILOT_ROLE_CANDIDATE_STATUS_VERBS[RoleCandidateStatus.Withdrawn],
    busy: "Withdrawing…",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The confirm button's words, taken from the status a status change sets. */
function toConfirmLabel(preview: CopilotActionPreview): ConfirmLabel {
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return ROLE_CANDIDATE_STATUS_CONFIRM_LABELS[preview.toStatus];
    case CopilotActionKind.SetRoleAssessmentStatus:
      return ROLE_ASSESSMENT_STATUS_CONFIRM_LABELS[preview.to];
    case CopilotActionKind.AddRoleAssessment:
      return preview.activate
        ? ADD_ACTIVE_ROLE_ASSESSMENT_CONFIRM_LABEL
        : CONFIRM_LABELS[preview.kind];
    default:
      return CONFIRM_LABELS[preview.kind];
  }
}

/** The page a confirmed action's result lives on. */
function toOutcomeLink(
  orgSlug: string,
  outcome: CopilotActionOutcome,
): OutcomeLink {
  switch (outcome.kind) {
    case CopilotActionKind.CreateRole:
    case CopilotActionKind.UpdateRole:
    case CopilotActionKind.RemoveRoleAssessment:
      return {
        href: buildOrgRoleRoute({ slug: orgSlug, roleId: outcome.roleId }),
        label: "Open role",
      };
    case CopilotActionKind.AddRoleAssessment:
    case CopilotActionKind.UpdateRoleAssessment:
    case CopilotActionKind.SetRoleAssessmentStatus:
      return {
        href: buildOrgRoleAssessmentRoute({
          slug: orgSlug,
          roleId: outcome.roleId,
          roleAssessmentId: outcome.roleAssessmentId,
        }),
        label: "Open assessment",
      };
    case CopilotActionKind.IssueAssessment:
    case CopilotActionKind.CancelAssessment:
    case CopilotActionKind.CompleteAssessment:
      return {
        href: buildOrgAssessmentRoute({
          slug: orgSlug,
          assessmentId: outcome.assessmentId,
        }),
        label: "Open assessment",
      };
    case CopilotActionKind.SetRoleCandidateStatus:
    case CopilotActionKind.AddRoleCandidateNote:
    case CopilotActionKind.ShortlistCandidate:
      return {
        href: buildOrgRoleCandidateRoute({
          slug: orgSlug,
          roleCandidateId: outcome.roleCandidateId,
        }),
        label: "Open candidate",
      };
  }
}

/** Who confirms the thread's actions, as the card names them to this viewer. */
function toDeciderName(viewer: CopilotActionViewer): string {
  if (viewer.access === CopilotThreadAccess.Author) return "you";
  return viewer.authorName ?? "the author";
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The kind icon in a tinted circle, the headline sentence, and its context line. */
function ActionCardHeader({
  preview,
  copy,
  isDestructive,
}: ActionCardHeaderProps) {
  const KindIcon = ACTION_ICONS[preview.kind];
  return (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full",
          isDestructive
            ? "bg-destructive/10 text-destructive"
            : "bg-primary/10 text-primary",
        )}
      >
        <KindIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col pt-0.5">
        <p className="text-sm font-medium text-foreground">{copy.headline}</p>
        {copy.context !== null && (
          <p className="text-xs text-muted-foreground">{copy.context}</p>
        )}
      </div>
    </div>
  );
}

/** The rows a card folds away, behind a toggle naming what they hold. */
function ActionCardDetails({ preview, summary }: ActionCardDetailsProps) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <CaretRight className="transition-transform group-data-[state=open]:rotate-90" />
        Details ({summary})
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-1.5 pt-2">
        <ActionDetails preview={preview} />
      </CollapsibleContent>
    </Collapsible>
  );
}

// Most cards have most of a day left, so the countdown waits in a tooltip
// rather than adding a line every card repeats.
/** Wrap a pending card's controls in a tooltip carrying its countdown, when there is one. */
function ExpiryHint({ expiresIn, children }: ExpiryHintProps) {
  if (expiresIn === null) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>Expires in {expiresIn}</TooltipContent>
    </Tooltip>
  );
}

/** Dismiss and the verb Confirm, with a spinner on whichever was sent. */
function PendingControls({
  action,
  viewer,
  isDestructive,
}: PendingControlsProps) {
  const decision = viewer.actionDecisions[action.id];
  const isDeciding = decision !== undefined;
  const confirmLabel = toConfirmLabel(action.preview);
  const confirm = () =>
    viewer.onDecide(action.id, CopilotActionDecision.Confirm);
  const confirmContent = (
    <>
      {decision === CopilotActionDecision.Confirm && (
        <CircleNotch className="motion-safe:animate-spin" />
      )}
      {decision === CopilotActionDecision.Confirm
        ? confirmLabel.busy
        : confirmLabel.idle}
    </>
  );

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="cursor-pointer"
        disabled={isDeciding}
        onClick={() =>
          viewer.onDecide(action.id, CopilotActionDecision.Dismiss)
        }
      >
        {decision === CopilotActionDecision.Dismiss && (
          <CircleNotch className="motion-safe:animate-spin" />
        )}
        {decision === CopilotActionDecision.Dismiss ? "Dismissing…" : "Dismiss"}
      </Button>
      {isDestructive ? (
        <Button
          variant="destructive"
          size="sm"
          className="cursor-pointer"
          disabled={isDeciding}
          onClick={confirm}
        >
          {confirmContent}
        </Button>
      ) : (
        <PrimaryCtaButton
          size="sm"
          className="cursor-pointer"
          disabled={isDeciding}
          onClick={confirm}
        >
          {confirmContent}
        </PrimaryCtaButton>
      )}
    </>
  );
}

/** Prefill the composer so the copilot re-reads the record and proposes again. */
function AskAgainButton({ preview, viewer }: AskAgainButtonProps) {
  if (viewer.access !== CopilotThreadAccess.Author) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="shrink-0 cursor-pointer"
      onClick={() => viewer.onAskAgain(preview)}
    >
      Ask again
    </Button>
  );
}

/** The card's last line: warning, expiry and buttons while pending, what happened after. */
function ActionCardFooter({
  action,
  displayStatus,
  viewer,
  isDestructive,
  isHiringDecision,
  now,
  timeZone,
}: ActionCardFooterProps) {
  const decidedAt =
    action.decidedAt === null || timeZone === null
      ? ""
      : ` · ${formatDateTime({ value: action.decidedAt, timeZone })}`;

  switch (displayStatus) {
    case CopilotActionDisplayStatus.Pending: {
      const expiresIn =
        now === null
          ? null
          : formatTimeDistance({ from: now, to: action.expiresAt });
      const isExpiryShown =
        now !== null &&
        differenceInMinutes(action.expiresAt, now) <
          COPILOT_ACTION_EXPIRY_SHOWN_UNDER_MINUTES;
      const tooltipExpiresIn = isExpiryShown ? null : expiresIn;
      if (viewer.access === CopilotThreadAccess.Reader) {
        return (
          <ExpiryHint expiresIn={tooltipExpiresIn}>
            <p className="self-start text-xs text-muted-foreground">
              Waiting for {toDeciderName(viewer)}&apos;s confirmation
              {isExpiryShown && ` · expires in ${expiresIn}`}
            </p>
          </ExpiryHint>
        );
      }
      return (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-destructive">
            {isHiringDecision && (
              <>
                <Warning weight="fill" className="shrink-0" />
                This is a hiring decision.
              </>
            )}
          </p>
          <ExpiryHint expiresIn={tooltipExpiresIn}>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {isExpiryShown && (
                <span className="text-xs text-muted-foreground">
                  Expires in {expiresIn}
                </span>
              )}
              <PendingControls
                action={action}
                viewer={viewer}
                isDestructive={isDestructive}
              />
            </div>
          </ExpiryHint>
        </div>
      );
    }
    case CopilotActionDisplayStatus.Confirmed: {
      const link =
        action.outcome === null
          ? null
          : toOutcomeLink(viewer.orgSlug, action.outcome);
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle weight="fill" className="shrink-0 text-primary" />
            Confirmed by {toDeciderName(viewer)}
            {decidedAt}
          </p>
          {link !== null && (
            <Button
              variant="link"
              size="sm"
              className="h-auto cursor-pointer p-0 text-xs"
              asChild
            >
              <Link href={link.href}>
                {link.label}
                <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      );
    }
    case CopilotActionDisplayStatus.Dismissed:
      return (
        <p className="text-xs text-muted-foreground">
          Dismissed{decidedAt} · nothing changed
        </p>
      );
    case CopilotActionDisplayStatus.Expired:
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <HourglassSimple className="shrink-0" />
            Expired unconfirmed · nothing changed
          </p>
          <AskAgainButton preview={action.preview} viewer={viewer} />
        </div>
      );
    case CopilotActionDisplayStatus.Failed:
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-start gap-1.5 text-xs text-destructive">
            <XCircle weight="fill" className="mt-0.5 shrink-0" />
            {action.errorMessage ?? "It could not be applied."} Nothing changed.
          </p>
          <AskAgainButton preview={action.preview} viewer={viewer} />
        </div>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every label comes from the server-written preview, never the model's prose, so
// the card shows exactly the change Confirm runs. Expiry is re-derived each minute.
/** One proposed change as a sentence, what it changes, and its decision footer. */
export function CopilotActionCard({ action, viewer }: CopilotActionCardProps) {
  const now = useNow();
  const timeZone = useLocalTimeZone();
  // Before mount there is no reader clock, so the stored status stands as is.
  const displayStatus = toCopilotActionDisplayStatus({
    status: action.status,
    expiresAt: action.expiresAt,
    now: now ?? action.proposedAt,
  });
  const { preview } = action;
  const copy = toCopilotActionCardCopy({
    preview,
    deciderName: toDeciderName(viewer),
  });
  const isHiringDecision =
    preview.kind === CopilotActionKind.SetRoleCandidateStatus &&
    ROLE_CANDIDATE_TERMINAL_STATUSES.includes(preview.toStatus);
  const isDestructive =
    isHiringDecision || preview.kind === CopilotActionKind.CancelAssessment;
  const isPending = displayStatus === CopilotActionDisplayStatus.Pending;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl bg-card p-4 ring-1",
        !isPending && "ring-border",
        isPending &&
          (isDestructive ? "ring-destructive/30" : "ring-primary/25"),
        (displayStatus === CopilotActionDisplayStatus.Dismissed ||
          displayStatus === CopilotActionDisplayStatus.Expired) &&
          "opacity-60",
      )}
    >
      <ActionCardHeader
        preview={preview}
        copy={copy}
        isDestructive={isDestructive}
      />
      <div className="flex flex-col gap-3 pl-10 empty:hidden">
        <ActionUpFront action={action} viewer={viewer} timeZone={timeZone} />
        {copy.detailsSummary !== null && (
          <ActionCardDetails preview={preview} summary={copy.detailsSummary} />
        )}
      </div>
      <div className="pl-10">
        <ActionCardFooter
          action={action}
          displayStatus={displayStatus}
          viewer={viewer}
          isDestructive={isDestructive}
          isHiringDecision={isHiringDecision}
          now={now}
          timeZone={timeZone}
        />
      </div>
    </div>
  );
}
