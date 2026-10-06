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
import Link from "next/link";
import { CopilotBriefBodyDiff } from "@/app/org/[orgSlug]/copilot/components/copilot-brief-body-diff";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { useNow } from "@/hooks/use-now";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { SUCCESS_CRITERION_PRIORITY_LABELS } from "@/lib/constants/success-criteria";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import {
  ROLE_CANDIDATE_SOURCE_LABELS,
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_TERMINAL_STATUSES,
} from "@/lib/constants/role-candidates";
import {
  ROLE_CATEGORY_LABELS,
  ROLE_STATUS_LABELS,
} from "@/lib/constants/roles";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  RoleAssessmentStatus,
  AssessmentStatus,
  CodeTaskType,
} from "@/lib/enums/assessments";
import {
  CopilotActionDecision,
  CopilotActionDisplayStatus,
  CopilotActionKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import {
  RoleCandidateSource,
  RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeCodeTaskReference } from "@/lib/helpers/assessments/describe-code-task-reference";
import { cn } from "@/lib/helpers/common/cn";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toCopilotActionDisplayStatus } from "@/lib/helpers/copilot/to-copilot-action-display-status";
import {
  buildOrgAssessmentRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  CodeTaskReference,
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type { CopilotActionViewer } from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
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
};

type ActionFieldRowProps = {
  label: string;
  children: React.ReactNode;
};

type DraftedBodyProps = {
  body: string;
};

type FollowUpQuestionsRowProps = {
  questions: RoleAssessmentFollowUpQuestion[];
};

type SuccessCriteriaRowProps = {
  successCriteria: RoleAssessmentSuccessCriterion[];
};

type CodeTaskReferenceRowProps = {
  reference: CodeTaskReference | null;
};

type ActionFieldsProps = {
  action: CopilotActionView;
  viewer: CopilotActionViewer;
  /** The reader's zone, or null before mount, when an outcome's own zone stands in. */
  timeZone: string | null;
};

type RoleAssessmentEditFieldsProps = {
  preview: Extract<
    CopilotActionPreview,
    { kind: CopilotActionKind.UpdateRoleAssessment }
  >;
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

const ACTION_KIND_LABELS: Record<CopilotActionKind, string> = {
  [CopilotActionKind.SetRoleCandidateStatus]: "Set status",
  [CopilotActionKind.AddRoleCandidateNote]: "Add note",
  [CopilotActionKind.CreateRole]: "Create role",
  [CopilotActionKind.ShortlistCandidate]: "Shortlist",
  [CopilotActionKind.IssueAssessment]: "Issue assessment",
  [CopilotActionKind.UpdateRole]: "Edit role",
  [CopilotActionKind.CancelAssessment]: "Cancel assessment",
  [CopilotActionKind.CompleteAssessment]: "Complete assessment",
  [CopilotActionKind.AddRoleAssessment]: "Add assessment",
  [CopilotActionKind.RemoveRoleAssessment]: "Remove assessment",
  [CopilotActionKind.UpdateRoleAssessment]: "Edit assessment",
  [CopilotActionKind.SetRoleAssessmentStatus]: "Change assessment status",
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
  [RoleAssessmentStatus.Active]: { idle: "Publish", busy: "Publishing…" },
  [RoleAssessmentStatus.Draft]: { idle: "Move to draft", busy: "Moving…" },
  [RoleAssessmentStatus.Archived]: { idle: "Archive", busy: "Archiving…" },
};

const ROLE_CANDIDATE_STATUS_CONFIRM_LABELS: Record<
  RoleCandidateStatus,
  ConfirmLabel
> = {
  [RoleCandidateStatus.Active]: { idle: "Reopen", busy: "Reopening…" },
  [RoleCandidateStatus.Hired]: { idle: "Hire", busy: "Hiring…" },
  [RoleCandidateStatus.Rejected]: { idle: "Reject", busy: "Rejecting…" },
  [RoleCandidateStatus.Withdrawn]: { idle: "Withdraw", busy: "Withdrawing…" },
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
    case CopilotActionKind.AddRoleAssessment:
      return `${preview.title} · ${preview.roleName}`;
    case CopilotActionKind.RemoveRoleAssessment:
    case CopilotActionKind.UpdateRoleAssessment:
    case CopilotActionKind.SetRoleAssessmentStatus:
      return `${preview.assessmentTitle} · ${preview.roleName}`;
    case CopilotActionKind.SetRoleCandidateStatus:
    case CopilotActionKind.AddRoleCandidateNote:
    case CopilotActionKind.IssueAssessment:
    case CopilotActionKind.CancelAssessment:
    case CopilotActionKind.CompleteAssessment:
      return `${preview.candidateName} · ${preview.roleName}`;
  }
}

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

// Listed in the enum's order rather than as stored, so two sets read the same.
/** A role assessment's enabled evals as one line of labels. */
function toEvalsLine(enabledEvals: AssessmentEval[]): string {
  const labels = Object.values(AssessmentEval)
    .filter((entry) => enabledEvals.includes(entry))
    .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label);
  return labels.length === 0 ? "None" : labels.join(", ");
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

// A note or a brief body is model-written text, so it is rendered as plain text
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

/** The follow-up questions a card sets, numbered in the order they are asked. */
function FollowUpQuestionsRow({ questions }: FollowUpQuestionsRowProps) {
  return (
    <ActionFieldRow label="Follow-up">
      {questions.length === 0 ? (
        <span className="text-muted-foreground">No questions</span>
      ) : (
        <ol className="flex list-decimal flex-col gap-1 pl-4">
          {questions.map((question, index) => (
            <li key={index}>
              {question.prompt}
              <span className="text-muted-foreground">
                {" "}
                · ~{question.suggestedMinutes} min
              </span>
            </li>
          ))}
        </ol>
      )}
    </ActionFieldRow>
  );
}

/** The success criteria a card sets, numbered in the order they are judged, each with its priority. */
function SuccessCriteriaRow({ successCriteria }: SuccessCriteriaRowProps) {
  return (
    <ActionFieldRow label="Criteria">
      {successCriteria.length === 0 ? (
        <span className="text-muted-foreground">None</span>
      ) : (
        <ol className="flex list-decimal flex-col gap-1 pl-4">
          {successCriteria.map((criterion, index) => (
            <li key={index}>
              {criterion.text}
              <span className="text-muted-foreground">
                {" "}
                · {SUCCESS_CRITERION_PRIORITY_LABELS[criterion.priority]}
              </span>
            </li>
          ))}
        </ol>
      )}
    </ActionFieldRow>
  );
}

/** The grader reference a card sets, summarised and marked as never shown to the candidate. */
function CodeTaskReferenceRow({ reference }: CodeTaskReferenceRowProps) {
  return (
    <ActionFieldRow label="Reference">
      {reference === null ? "Cleared" : describeCodeTaskReference(reference)}
      <span className="text-muted-foreground"> · grader only</span>
    </ActionFieldRow>
  );
}

/** The warning a hiring decision carries above its destructive button. */
function HiringDecisionWarning({ candidateName }: HiringDecisionWarningProps) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-destructive">
      <Warning weight="fill" className="shrink-0" />A hiring decision.{" "}
      {candidateName} is no longer active in this role.
    </p>
  );
}

/** The before → after rows of a role assessment edit, content and settings alike. */
function RoleAssessmentEditFields({ preview }: RoleAssessmentEditFieldsProps) {
  const fromEvals =
    preview.settings === null
      ? ""
      : toEvalsLine(preview.settings.from.enabledEvals);
  const toEvals =
    preview.settings === null
      ? ""
      : toEvalsLine(preview.settings.to.enabledEvals);
  const changesFollowUpQuestions =
    preview.settings !== null &&
    !areFollowUpQuestionsEqual(
      preview.settings.from.followUp.questions,
      preview.settings.to.followUp.questions,
    );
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
      {preview.stackTags !== null && (
        <ActionFieldRow label="Stack">
          {preview.stackTags.to.length === 0 ? (
            <span className="text-muted-foreground">Cleared</span>
          ) : (
            preview.stackTags.to.join(", ")
          )}
        </ActionFieldRow>
      )}
      {preview.templateRepository !== null && (
        <ActionFieldRow label="Starts from">
          {preview.templateRepository.to ?? (
            <span className="text-muted-foreground">A blank repository</span>
          )}
        </ActionFieldRow>
      )}
      {preview.settings !== null && (
        <ActionFieldRow label="Given as">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {describeAssessmentSettings(preview.settings.from).join(" · ")}
            <ArrowRight className="text-muted-foreground" />
            {describeAssessmentSettings(preview.settings.to).join(" · ")}
          </span>
        </ActionFieldRow>
      )}
      {fromEvals !== toEvals && (
        <ActionFieldRow label="Evals">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {fromEvals}
            <ArrowRight className="text-muted-foreground" />
            {toEvals}
          </span>
        </ActionFieldRow>
      )}
      {preview.settings !== null && changesFollowUpQuestions && (
        <FollowUpQuestionsRow
          questions={preview.settings.to.followUp.questions}
        />
      )}
      {preview.successCriteria !== null && (
        <SuccessCriteriaRow successCriteria={preview.successCriteria.to} />
      )}
      {preview.codeTaskReference !== null && (
        <CodeTaskReferenceRow reference={preview.codeTaskReference.to} />
      )}
      {preview.bumpsVersion && (
        <ActionFieldRow label="Version">
          v{preview.version}
          <ArrowRight className="mx-1.5 inline text-muted-foreground" />v
          {preview.version + 1}
          <span className="text-muted-foreground">
            {" "}
            · sent assessments keep v{preview.version}
          </span>
        </ActionFieldRow>
      )}
      {preview.body !== null && (
        <CopilotBriefBodyDiff from={preview.body.from} to={preview.body.to} />
      )}
      {preview.settings !== null && (
        <p className="text-xs text-muted-foreground">
          Assessments already sent keep the settings they went out with.
        </p>
      )}
    </>
  );
}

// Deadlines read as relative to the confirm until one happens, then as the
// instants the confirm actually set.
/** The labelled before → after rows for each kind of change. */
function ActionFields({ action, viewer, timeZone }: ActionFieldsProps) {
  const { preview, outcome } = action;
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return (
        <ActionFieldRow label="Status">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {ROLE_CANDIDATE_STATUS_LABELS[preview.fromStatus]}
            <ArrowRight className="text-muted-foreground" />
            {ROLE_CANDIDATE_STATUS_LABELS[preview.toStatus]}
          </span>
        </ActionFieldRow>
      );
    case CopilotActionKind.AddRoleCandidateNote:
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
              <span className="text-muted-foreground">
                {" "}
                (guessed from the name)
              </span>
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
            {ROLE_CANDIDATE_SOURCE_LABELS[RoleCandidateSource.Copilot]}
          </ActionFieldRow>
          {preview.otherRoleCandidates.length > 0 && (
            <ActionFieldRow label="Also on">
              <ul className="flex flex-col">
                {preview.otherRoleCandidates.map((other) => (
                  <li key={other.roleName}>
                    {other.roleName} ·{" "}
                    {ROLE_CANDIDATE_STATUS_LABELS[other.status]}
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
          <ActionFieldRow label="Assessment">
            {preview.assessmentTitle}
            <span className="text-muted-foreground">
              {" "}
              · ~{preview.expectedHours}h
            </span>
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
            ) : preview.timeLimitMinutes !== null ? (
              `No due date · ${pluralize(preview.timeLimitMinutes, "minute")} from when they press Start`
            ) : preview.dueInDays === null ? (
              <>
                {pluralize(preview.deadlineDays, "day")} after they accept
                <span className="text-muted-foreground">
                  {" "}
                  (assessment default)
                </span>
              </>
            ) : (
              `${pluralize(preview.dueInDays, "day")} ${confirmWhen}`
            )}
          </ActionFieldRow>
          <ActionFieldRow label="Email">
            None sent. Share the link from the candidate page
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
          <ActionFieldRow label="Assessment">
            {preview.assessmentTitle}
          </ActionFieldRow>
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
          <ActionFieldRow label="Assessment">
            {preview.assessmentTitle}
          </ActionFieldRow>
          <ActionFieldRow label="Status">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {ASSESSMENT_STATUS_LABELS[AssessmentStatus.Submitted]}
              <ArrowRight className="text-muted-foreground" />
              {ASSESSMENT_STATUS_LABELS[AssessmentStatus.Completed]}
            </span>
          </ActionFieldRow>
        </>
      );
    case CopilotActionKind.AddRoleAssessment:
      return (
        <>
          {preview.settings.codeTaskType !== null &&
            preview.settings.codeTaskType !== CodeTaskType.General && (
              <ActionFieldRow label="Task">
                {CODE_TASK_TYPE_POLICIES[preview.settings.codeTaskType].label}
              </ActionFieldRow>
            )}
          <ActionFieldRow label="Given as">
            {describeAssessmentSettings(preview.settings).join(" · ")}
          </ActionFieldRow>
          <ActionFieldRow label="Evals">
            {toEvalsLine(preview.settings.enabledEvals)}
          </ActionFieldRow>
          {preview.templateRepositoryFullName !== null && (
            <ActionFieldRow label="Starts from">
              {preview.templateRepositoryFullName}
            </ActionFieldRow>
          )}
          {preview.codeTaskReference !== null && (
            <CodeTaskReferenceRow reference={preview.codeTaskReference} />
          )}
          {preview.settings.followUp.enabled && (
            <FollowUpQuestionsRow
              questions={preview.settings.followUp.questions}
            />
          )}
          {preview.successCriteria.length > 0 && (
            <SuccessCriteriaRow successCriteria={preview.successCriteria} />
          )}
          {preview.stackTags.length > 0 && (
            <ActionFieldRow label="Stack">
              {preview.stackTags.join(", ")}
            </ActionFieldRow>
          )}
          <ActionFieldRow label="Status">
            {preview.activate
              ? `${ROLE_ASSESSMENT_STATUS_LABELS[RoleAssessmentStatus.Active]}, ready to send`
              : `${ROLE_ASSESSMENT_STATUS_LABELS[RoleAssessmentStatus.Draft]}, not sendable until published`}
          </ActionFieldRow>
          <DraftedBody body={preview.body} />
        </>
      );
    case CopilotActionKind.UpdateRoleAssessment:
      return <RoleAssessmentEditFields preview={preview} />;
    case CopilotActionKind.SetRoleAssessmentStatus:
      return (
        <>
          <ActionFieldRow label="Status">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {ROLE_ASSESSMENT_STATUS_LABELS[preview.from]}
              <ArrowRight className="text-muted-foreground" />
              {ROLE_ASSESSMENT_STATUS_LABELS[preview.to]}
            </span>
          </ActionFieldRow>
          {preview.to === RoleAssessmentStatus.Active && (
            <p className="text-xs text-muted-foreground">
              {preview.roleName} can send it to candidates once it is published.
            </p>
          )}
        </>
      );
    case CopilotActionKind.RemoveRoleAssessment:
      return (
        <>
          <ActionFieldRow label="Assessment">
            {preview.assessmentTitle}
          </ActionFieldRow>
          <ActionFieldRow label="Role">{preview.roleName}</ActionFieldRow>
          <ActionFieldRow label="Sent">
            {preview.sentCount === 0
              ? "None sent from it, so it is deleted"
              : `${pluralize(preview.sentCount, "assessment")} kept, so it is archived rather than deleted`}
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
    <div className="flex shrink-0 items-center gap-2">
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
    preview.kind === CopilotActionKind.SetRoleCandidateStatus &&
    ROLE_CANDIDATE_TERMINAL_STATUSES.includes(preview.toStatus)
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
