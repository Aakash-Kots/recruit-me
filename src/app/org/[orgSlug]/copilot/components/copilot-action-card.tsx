"use client";

import { useState } from "react";
import {
  ArrowRight,
  CheckCircle,
  CircleNotch,
  FilePlus,
  Flag,
  HourglassSimple,
  type Icon,
  Kanban,
  LinkBreak,
  LinkSimple,
  NotePencil,
  PaperPlaneTilt,
  PencilLine,
  PencilSimple,
  Prohibit,
  SealCheck,
  UserPlus,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { CopilotBriefBodyDiff } from "@/app/org/[orgSlug]/copilot/components/copilot-brief-body-diff";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { useNow } from "@/hooks/use-now";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_FORMAT_LABELS,
  ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import {
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
  LEAD_TERMINAL_STATUSES,
} from "@/lib/constants/leads";
import {
  ROLE_CATEGORY_LABELS,
  ROLE_STATUS_LABELS,
} from "@/lib/constants/roles";
import {
  AssessmentBriefStatus,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CopilotActionDecision,
  CopilotActionDisplayStatus,
  CopilotActionKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { LeadSource, LeadStatus } from "@/lib/enums/leads";
import { cn } from "@/lib/helpers/common/cn";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toCopilotActionDisplayStatus } from "@/lib/helpers/copilot/to-copilot-action-display-status";
import {
  buildOrgAssessmentRoute,
  buildOrgBriefRoute,
  buildOrgLeadRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
} from "@/lib/schemas";
import type { CopilotActionViewer } from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";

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
};

type ActionFieldRowProps = {
  label: string;
  children: React.ReactNode;
};

type DraftedBodyProps = {
  body: string;
};

type BriefBudgetProps = {
  format: AssessmentFormat;
  expectedHours: number;
  timeLimitMinutes: number | null;
};

type ActionFieldsProps = {
  action: CopilotActionView;
  viewer: CopilotActionViewer;
  /** The reader's zone, or null before mount, when an outcome's own zone stands in. */
  timeZone: string | null;
};

type HiringDecisionWarningProps = {
  candidateName: string;
};

type ActionCardFooterProps = {
  action: CopilotActionView;
  displayStatus: CopilotActionDisplayStatus;
  viewer: CopilotActionViewer;
  /** A hiring decision or a cancellation, whose Confirm reads as destructive. */
  isDestructive: boolean;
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
  [CopilotActionKind.SetLeadStatus]: Flag,
  [CopilotActionKind.AddLeadNote]: NotePencil,
  [CopilotActionKind.CreateRole]: Kanban,
  [CopilotActionKind.ShortlistCandidate]: UserPlus,
  [CopilotActionKind.IssueAssessment]: PaperPlaneTilt,
  [CopilotActionKind.UpdateRole]: PencilSimple,
  [CopilotActionKind.CancelAssessment]: Prohibit,
  [CopilotActionKind.CompleteAssessment]: SealCheck,
  [CopilotActionKind.CreateBrief]: FilePlus,
  [CopilotActionKind.UpdateBrief]: PencilLine,
  [CopilotActionKind.AddRoleBrief]: LinkSimple,
  [CopilotActionKind.RemoveRoleBrief]: LinkBreak,
};

const ACTION_KIND_LABELS: Record<CopilotActionKind, string> = {
  [CopilotActionKind.SetLeadStatus]: "Set status",
  [CopilotActionKind.AddLeadNote]: "Add note",
  [CopilotActionKind.CreateRole]: "Create role",
  [CopilotActionKind.ShortlistCandidate]: "Shortlist",
  [CopilotActionKind.IssueAssessment]: "Issue assessment",
  [CopilotActionKind.UpdateRole]: "Edit role",
  [CopilotActionKind.CancelAssessment]: "Cancel assessment",
  [CopilotActionKind.CompleteAssessment]: "Complete assessment",
  [CopilotActionKind.CreateBrief]: "Write brief",
  [CopilotActionKind.UpdateBrief]: "Edit brief",
  [CopilotActionKind.AddRoleBrief]: "Add brief to role",
  [CopilotActionKind.RemoveRoleBrief]: "Remove brief from role",
};

// The button names the change it makes, so a Reject never reads as a bland
// Confirm; a status change takes its verb from the status it sets.
const CONFIRM_LABELS: Record<
  Exclude<CopilotActionKind, CopilotActionKind.SetLeadStatus>,
  ConfirmLabel
> = {
  [CopilotActionKind.AddLeadNote]: { idle: "Add note", busy: "Adding…" },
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
  [CopilotActionKind.CreateBrief]: { idle: "Create draft", busy: "Creating…" },
  [CopilotActionKind.UpdateBrief]: { idle: "Save", busy: "Saving…" },
  [CopilotActionKind.AddRoleBrief]: { idle: "Add", busy: "Adding…" },
  [CopilotActionKind.RemoveRoleBrief]: { idle: "Remove", busy: "Removing…" },
};

const CREATE_ACTIVE_BRIEF_CONFIRM_LABEL: ConfirmLabel = {
  idle: "Create and activate",
  busy: "Creating…",
};

const LEAD_STATUS_CONFIRM_LABELS: Record<LeadStatus, ConfirmLabel> = {
  [LeadStatus.Active]: { idle: "Reopen", busy: "Reopening…" },
  [LeadStatus.Hired]: { idle: "Hire", busy: "Hiring…" },
  [LeadStatus.Rejected]: { idle: "Reject", busy: "Rejecting…" },
  [LeadStatus.Withdrawn]: { idle: "Withdraw", busy: "Withdrawing…" },
};

// Past either bound the note is clamped behind Show more, so a long draft
// cannot push the card's buttons out of view.
const NOTE_CLAMP_MIN_CHARS = 280;
const NOTE_CLAMP_MIN_LINES = 4;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The line under the kind label naming what the change touches. */
function toTargetLine(preview: CopilotActionPreview): string {
  switch (preview.kind) {
    case CopilotActionKind.CreateRole:
      return preview.name;
    case CopilotActionKind.ShortlistCandidate:
      return `${preview.candidateName} → ${preview.roleName}`;
    case CopilotActionKind.UpdateRole:
      return preview.roleName;
    case CopilotActionKind.CreateBrief:
      return preview.title;
    case CopilotActionKind.UpdateBrief:
      return preview.briefTitle;
    case CopilotActionKind.AddRoleBrief:
    case CopilotActionKind.RemoveRoleBrief:
      return `${preview.briefTitle} · ${preview.roleName}`;
    case CopilotActionKind.SetLeadStatus:
    case CopilotActionKind.AddLeadNote:
    case CopilotActionKind.IssueAssessment:
    case CopilotActionKind.CancelAssessment:
    case CopilotActionKind.CompleteAssessment:
      return `${preview.candidateName} · ${preview.roleName}`;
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
    case CopilotActionKind.AddRoleBrief:
    case CopilotActionKind.RemoveRoleBrief:
      return {
        href: buildOrgRoleRoute({ slug: orgSlug, roleId: outcome.roleId }),
        label: "Open role",
      };
    case CopilotActionKind.CreateBrief:
    case CopilotActionKind.UpdateBrief:
      return {
        href: buildOrgBriefRoute({ slug: orgSlug, briefId: outcome.briefId }),
        label: "Open brief",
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
    case CopilotActionKind.SetLeadStatus:
    case CopilotActionKind.AddLeadNote:
    case CopilotActionKind.ShortlistCandidate:
      return {
        href: buildOrgLeadRoute({ slug: orgSlug, leadId: outcome.leadId }),
        label: "Open lead",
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

/** The kind icon and label, and the line naming what the change touches. */
function ActionCardHeader({ preview }: ActionCardHeaderProps) {
  const KindIcon = ACTION_ICONS[preview.kind];
  return (
    <div className="flex items-start gap-3 px-4 pt-3 pb-2">
      <KindIcon className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="flex min-w-0 flex-col">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {ACTION_KIND_LABELS[preview.kind]}
        </p>
        <p className="truncate text-sm font-medium text-foreground">
          {toTargetLine(preview)}
        </p>
      </div>
    </div>
  );
}

/** One labelled row of a card's fields. */
function ActionFieldRow({ label, children }: ActionFieldRowProps) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 text-foreground">{children}</span>
    </div>
  );
}

// A note or a brief is model-written text, so it is rendered as plain text
// under a rule, never as Markdown.
/** A drafted note or brief body, clamped behind Show more once it runs long. */
function DraftedBody({ body }: DraftedBodyProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong =
    body.length > NOTE_CLAMP_MIN_CHARS ||
    body.split("\n").length > NOTE_CLAMP_MIN_LINES;

  return (
    <div className="flex flex-col items-start gap-1 border-l-2 border-border pl-3">
      <p
        className={cn(
          "text-sm whitespace-pre-wrap text-foreground",
          isLong && !isExpanded && "line-clamp-4",
        )}
      >
        {body}
      </p>
      {isLong && (
        <button
          type="button"
          className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/** A brief's format and time budget, as one field row reads it. */
function BriefBudget({ format, expectedHours, timeLimitMinutes }: BriefBudgetProps) {
  return (
    <>
      {ASSESSMENT_FORMAT_LABELS[format]}
      <span className="text-muted-foreground">
        {format === AssessmentFormat.Timed && timeLimitMinutes !== null
          ? ` · ${pluralize(timeLimitMinutes, "minute")} from Start`
          : ` · ~${expectedHours}h`}
      </span>
    </>
  );
}

/** The warning a hiring decision carries above its destructive button. */
function HiringDecisionWarning({ candidateName }: HiringDecisionWarningProps) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-destructive">
      <Warning weight="fill" className="shrink-0" />
      A hiring decision. {candidateName} is no longer active in this role.
    </p>
  );
}

// Deadlines read as relative to the confirm until one happens, then as the
// instants the confirm actually set.
/** The labelled before → after rows for each kind of change. */
function ActionFields({ action, viewer, timeZone }: ActionFieldsProps) {
  const { preview, outcome } = action;
  switch (preview.kind) {
    case CopilotActionKind.SetLeadStatus:
      return (
        <ActionFieldRow label="Status">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {LEAD_STATUS_LABELS[preview.fromStatus]}
            <ArrowRight className="text-muted-foreground" />
            {LEAD_STATUS_LABELS[preview.toStatus]}
          </span>
        </ActionFieldRow>
      );
    case CopilotActionKind.AddLeadNote:
      return (
        <>
          <DraftedBody body={preview.body} />
          <p className="text-xs text-muted-foreground">
            Posted as {toDeciderName(viewer)}
          </p>
        </>
      );
    case CopilotActionKind.CreateRole:
      return (
        <>
          <ActionFieldRow label="Category">
            {ROLE_CATEGORY_LABELS[preview.category]}
            {preview.categoryGuessed && (
              <span className="text-muted-foreground"> (guessed from the name)</span>
            )}
          </ActionFieldRow>
          {preview.description !== null && (
            <ActionFieldRow label="Description">
              <span className="line-clamp-2">{preview.description}</span>
            </ActionFieldRow>
          )}
        </>
      );
    case CopilotActionKind.ShortlistCandidate:
      return (
        <>
          <ActionFieldRow label="Source">
            {LEAD_SOURCE_LABELS[LeadSource.Copilot]}
          </ActionFieldRow>
          {preview.otherLeads.length > 0 && (
            <ActionFieldRow label="Also on">
              <ul className="flex flex-col">
                {preview.otherLeads.map((other) => (
                  <li key={other.roleName}>
                    {other.roleName} · {LEAD_STATUS_LABELS[other.status]}
                  </li>
                ))}
              </ul>
            </ActionFieldRow>
          )}
        </>
      );
    case CopilotActionKind.IssueAssessment: {
      const issued =
        outcome?.kind === CopilotActionKind.IssueAssessment ? outcome : null;
      const confirmWhen =
        viewer.access === CopilotThreadAccess.Author
          ? "after you confirm"
          : "after confirmation";
      return (
        <>
          <ActionFieldRow label="Brief">
            {preview.briefTitle}
            <span className="text-muted-foreground"> · ~{preview.expectedHours}h</span>
          </ActionFieldRow>
          <ActionFieldRow label="Invitation">
            {issued === null
              ? `Expires ${pluralize(preview.expiresInDays, "day")} ${confirmWhen}`
              : `Expires ${formatDateTime({
                  value: new Date(issued.invitationExpiresAt),
                  timeZone: timeZone ?? issued.timeZone,
                })}`}
          </ActionFieldRow>
          <ActionFieldRow label="Due">
            {issued !== null && issued.dueAt !== null ? (
              formatDateTime({
                value: new Date(issued.dueAt),
                timeZone: timeZone ?? issued.timeZone,
              })
            ) : preview.briefTimeLimitMinutes !== null ? (
              `No due date · ${pluralize(preview.briefTimeLimitMinutes, "minute")} from when they press Start`
            ) : preview.dueInDays === null ? (
              <>
                {pluralize(preview.briefDeadlineDays, "day")} after they accept
                <span className="text-muted-foreground"> (brief default)</span>
              </>
            ) : (
              `${pluralize(preview.dueInDays, "day")} ${confirmWhen}`
            )}
          </ActionFieldRow>
          <ActionFieldRow label="Email">
            None sent. Share the link from the lead page
          </ActionFieldRow>
        </>
      );
    }
    case CopilotActionKind.UpdateRole:
      return (
        <>
          {preview.name !== null && (
            <ActionFieldRow label="Name">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {preview.name.from}
                <ArrowRight className="text-muted-foreground" />
                {preview.name.to}
              </span>
            </ActionFieldRow>
          )}
          {preview.description !== null && (
            <ActionFieldRow label="Description">
              {preview.description.to === null ? (
                <span className="text-muted-foreground">Cleared</span>
              ) : (
                <span className="line-clamp-2">{preview.description.to}</span>
              )}
            </ActionFieldRow>
          )}
          {preview.category !== null && (
            <ActionFieldRow label="Category">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {ROLE_CATEGORY_LABELS[preview.category.from]}
                <ArrowRight className="text-muted-foreground" />
                {ROLE_CATEGORY_LABELS[preview.category.to]}
              </span>
            </ActionFieldRow>
          )}
          {preview.status !== null && (
            <ActionFieldRow label="Status">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {ROLE_STATUS_LABELS[preview.status.from]}
                <ArrowRight className="text-muted-foreground" />
                {ROLE_STATUS_LABELS[preview.status.to]}
              </span>
            </ActionFieldRow>
          )}
        </>
      );
    case CopilotActionKind.CancelAssessment:
      return (
        <>
          <ActionFieldRow label="Brief">{preview.briefTitle}</ActionFieldRow>
          <ActionFieldRow label="Status">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {ASSESSMENT_STATUS_LABELS[preview.fromStatus]}
              <ArrowRight className="text-muted-foreground" />
              {ASSESSMENT_STATUS_LABELS[AssessmentStatus.Cancelled]}
            </span>
          </ActionFieldRow>
          {preview.freezesRepository && (
            <ActionFieldRow label="Repository">
              {preview.fromStatus === AssessmentStatus.Ready
                ? "Frozen before they start, so they keep read access only"
                : "Frozen, so the candidate can no longer push"}
            </ActionFieldRow>
          )}
        </>
      );
    case CopilotActionKind.CompleteAssessment:
      return (
        <>
          <ActionFieldRow label="Brief">{preview.briefTitle}</ActionFieldRow>
          <ActionFieldRow label="Status">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {ASSESSMENT_STATUS_LABELS[AssessmentStatus.Submitted]}
              <ArrowRight className="text-muted-foreground" />
              {ASSESSMENT_STATUS_LABELS[AssessmentStatus.Completed]}
            </span>
          </ActionFieldRow>
        </>
      );
    case CopilotActionKind.CreateBrief:
      return (
        <>
          <ActionFieldRow label="Role">
            {preview.roleName ?? (
              <span className="text-muted-foreground">None</span>
            )}
          </ActionFieldRow>
          <ActionFieldRow label="Format">
            <BriefBudget
              format={preview.format}
              expectedHours={preview.expectedHours}
              timeLimitMinutes={preview.timeLimitMinutes}
            />
          </ActionFieldRow>
          {preview.format === AssessmentFormat.TakeHome && (
            <ActionFieldRow label="Deadline">
              {pluralize(preview.deadlineDays, "day")} after they accept
            </ActionFieldRow>
          )}
          {preview.stackTags.length > 0 && (
            <ActionFieldRow label="Stack">{preview.stackTags.join(", ")}</ActionFieldRow>
          )}
          <ActionFieldRow label="Status">
            {preview.activate
              ? `${ASSESSMENT_BRIEF_STATUS_LABELS[AssessmentBriefStatus.Active]}, ready to send`
              : `${ASSESSMENT_BRIEF_STATUS_LABELS[AssessmentBriefStatus.Draft]}, not sendable until made active`}
          </ActionFieldRow>
          <DraftedBody body={preview.body} />
        </>
      );
    case CopilotActionKind.UpdateBrief:
      return (
        <>
          {preview.title !== null && (
            <ActionFieldRow label="Title">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {preview.title.from}
                <ArrowRight className="text-muted-foreground" />
                {preview.title.to}
              </span>
            </ActionFieldRow>
          )}
          {preview.format !== null && (
            <ActionFieldRow label="Format">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {ASSESSMENT_FORMAT_LABELS[preview.format.from]}
                <ArrowRight className="text-muted-foreground" />
                {ASSESSMENT_FORMAT_LABELS[preview.format.to]}
              </span>
            </ActionFieldRow>
          )}
          {preview.timeLimitMinutes !== null && (
            <ActionFieldRow label="Time limit">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {preview.timeLimitMinutes.from === null
                  ? "None"
                  : pluralize(preview.timeLimitMinutes.from, "minute")}
                <ArrowRight className="text-muted-foreground" />
                {preview.timeLimitMinutes.to === null
                  ? "None"
                  : pluralize(preview.timeLimitMinutes.to, "minute")}
              </span>
            </ActionFieldRow>
          )}
          {preview.expectedHours !== null && (
            <ActionFieldRow label="Expected">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                ~{preview.expectedHours.from}h
                <ArrowRight className="text-muted-foreground" />
                ~{preview.expectedHours.to}h
              </span>
            </ActionFieldRow>
          )}
          {preview.deadlineDays !== null && (
            <ActionFieldRow label="Deadline">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {pluralize(preview.deadlineDays.from, "day")}
                <ArrowRight className="text-muted-foreground" />
                {pluralize(preview.deadlineDays.to, "day")}
              </span>
            </ActionFieldRow>
          )}
          {preview.stackTags !== null && (
            <ActionFieldRow label="Stack">
              {preview.stackTags.to.length === 0 ? (
                <span className="text-muted-foreground">Cleared</span>
              ) : (
                preview.stackTags.to.join(", ")
              )}
            </ActionFieldRow>
          )}
          {preview.bumpsVersion && (
            <ActionFieldRow label="Version">
              v{preview.version}
              <ArrowRight className="mx-1.5 inline text-muted-foreground" />
              v{preview.version + 1}
              <span className="text-muted-foreground">
                {" "}
                · sent assessments keep v{preview.version}
              </span>
            </ActionFieldRow>
          )}
          {preview.body !== null && (
            <CopilotBriefBodyDiff from={preview.body.from} to={preview.body.to} />
          )}
        </>
      );
    case CopilotActionKind.AddRoleBrief:
      return (
        <>
          <ActionFieldRow label="Brief">
            {preview.briefTitle}
            <span className="text-muted-foreground">
              {" "}
              · {ASSESSMENT_BRIEF_STATUS_LABELS[preview.briefStatus]}
            </span>
          </ActionFieldRow>
          <ActionFieldRow label="Role">{preview.roleName}</ActionFieldRow>
          {preview.briefStatus === AssessmentBriefStatus.Draft && (
            <p className="text-xs text-muted-foreground">
              A draft can&apos;t be sent until it is made active.
            </p>
          )}
        </>
      );
    case CopilotActionKind.RemoveRoleBrief:
      return (
        <>
          <ActionFieldRow label="Brief">{preview.briefTitle}</ActionFieldRow>
          <ActionFieldRow label="Role">{preview.roleName}</ActionFieldRow>
          <ActionFieldRow label="Sent">
            {preview.sentCount === 0
              ? "None sent from it on this role"
              : `${pluralize(preview.sentCount, "assessment")} kept, shown under Not on role`}
          </ActionFieldRow>
        </>
      );
  }
}

/** Dismiss and the verb Confirm, with a spinner on whichever was sent. */
function PendingControls({
  action,
  viewer,
  isDestructive,
}: PendingControlsProps) {
  const decision = viewer.actionDecisions[action.id];
  const isDeciding = decision !== undefined;
  const confirmLabel =
    action.preview.kind === CopilotActionKind.SetLeadStatus
      ? LEAD_STATUS_CONFIRM_LABELS[action.preview.toStatus]
      : action.preview.kind === CopilotActionKind.CreateBrief &&
          action.preview.activate
        ? CREATE_ACTIVE_BRIEF_CONFIRM_LABEL
        : CONFIRM_LABELS[action.preview.kind];

  return (
    <div className="flex shrink-0 items-center gap-2">
      <Button
        variant="ghost"
        size="sm"
        className="cursor-pointer"
        disabled={isDeciding}
        onClick={() => viewer.onDecide(action.id, CopilotActionDecision.Dismiss)}
      >
        {decision === CopilotActionDecision.Dismiss && (
          <CircleNotch className="motion-safe:animate-spin" />
        )}
        {decision === CopilotActionDecision.Dismiss ? "Dismissing…" : "Dismiss"}
      </Button>
      <Button
        variant={isDestructive ? "destructive" : "default"}
        size="sm"
        className="cursor-pointer"
        disabled={isDeciding}
        onClick={() => viewer.onDecide(action.id, CopilotActionDecision.Confirm)}
      >
        {decision === CopilotActionDecision.Confirm && (
          <CircleNotch className="motion-safe:animate-spin" />
        )}
        {decision === CopilotActionDecision.Confirm
          ? confirmLabel.busy
          : confirmLabel.idle}
      </Button>
    </div>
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

/** The card's last line: expiry and buttons while pending, what happened after. */
function ActionCardFooter({
  action,
  displayStatus,
  viewer,
  isDestructive,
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
      if (viewer.access === CopilotThreadAccess.Reader) {
        return (
          <p className="text-xs text-muted-foreground">
            Waiting for {toDeciderName(viewer)}&apos;s confirmation
            {expiresIn !== null && ` · expires in ${expiresIn}`}
          </p>
        );
      }
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {expiresIn !== null && `Expires in ${expiresIn}`}
          </p>
          <PendingControls
            action={action}
            viewer={viewer}
            isDestructive={isDestructive}
          />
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
/** One proposed change: what it touches, before → after, and its decision footer. */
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
  const hiringDecisionCandidate =
    preview.kind === CopilotActionKind.SetLeadStatus &&
    LEAD_TERMINAL_STATUSES.includes(preview.toStatus)
      ? preview.candidateName
      : null;
  const isDestructive =
    hiringDecisionCandidate !== null ||
    preview.kind === CopilotActionKind.CancelAssessment;
  const isSettledUnchanged =
    displayStatus === CopilotActionDisplayStatus.Dismissed ||
    displayStatus === CopilotActionDisplayStatus.Expired;

  return (
    <div
      className={cn(
        "flex flex-col rounded-xl border border-border bg-card",
        isSettledUnchanged && "opacity-60",
      )}
    >
      <ActionCardHeader preview={preview} />
      <div
        className={cn(
          "flex flex-col gap-1.5 border-t border-border px-4 py-3",
          displayStatus === CopilotActionDisplayStatus.Dismissed &&
            "line-through",
        )}
      >
        <ActionFields action={action} viewer={viewer} timeZone={timeZone} />
      </div>
      {hiringDecisionCandidate !== null &&
        displayStatus === CopilotActionDisplayStatus.Pending && (
          <div className="px-4 pb-3">
            <HiringDecisionWarning candidateName={hiringDecisionCandidate} />
          </div>
        )}
      <div className="border-t border-border px-4 py-2.5">
        <ActionCardFooter
          action={action}
          displayStatus={displayStatus}
          viewer={viewer}
          isDestructive={isDestructive}
          now={now}
          timeZone={timeZone}
        />
      </div>
    </div>
  );
}
