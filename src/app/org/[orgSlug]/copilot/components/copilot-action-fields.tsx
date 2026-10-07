"use client";

import { type ReactNode, useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { CopilotBriefBodyDiff } from "@/app/org/[orgSlug]/copilot/components/copilot-brief-body-diff";
import {
  ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import {
  ROLE_CATEGORY_LABELS,
  ROLE_STATUS_LABELS,
} from "@/lib/constants/roles";
import { SUCCESS_CRITERION_PRIORITY_LABELS } from "@/lib/constants/success-criteria";
import {
  AssessmentStatus,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CopilotActionDetailRow,
  CopilotActionKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { describeEnabledEvals } from "@/lib/helpers/assessment-evals/describe-enabled-evals";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeCodeTaskReference } from "@/lib/helpers/assessments/describe-code-task-reference";
import { cn } from "@/lib/helpers/common/cn";
import { toCopilotActionDetailEntries } from "@/lib/helpers/copilot/to-copilot-action-detail-entries";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  CodeTaskReference,
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type { CopilotActionViewer } from "@/lib/types/copilot";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ActionUpFrontProps = {
  action: CopilotActionView;
  viewer: CopilotActionViewer;
  /** The reader's zone, or null before mount, when an outcome's own zone stands in. */
  timeZone: string | null;
};

type ActionDetailsProps = {
  preview: CopilotActionPreview;
};

type UpFrontRowsProps = {
  children: ReactNode;
};

type ActionFieldRowProps = {
  label: string;
  children: ReactNode;
};

type StatusChangeProps = {
  from: string;
  to: string;
};

type TextDiffProps = {
  from: string;
  to: string;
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

type IssueAssessmentFieldsProps = {
  action: CopilotActionView;
  preview: Extract<
    CopilotActionPreview,
    { kind: CopilotActionKind.IssueAssessment }
  >;
  viewer: CopilotActionViewer;
  timeZone: string | null;
};

type AddRoleAssessmentDetailRowProps = {
  row: CopilotActionDetailRow;
  preview: Extract<
    CopilotActionPreview,
    { kind: CopilotActionKind.AddRoleAssessment }
  >;
};

type UpdateRoleAssessmentPreview = Extract<
  CopilotActionPreview,
  { kind: CopilotActionKind.UpdateRoleAssessment }
>;

type UpdateRoleAssessmentProps = {
  preview: UpdateRoleAssessmentPreview;
};

type UpdateRoleAssessmentDetailRowProps = {
  row: CopilotActionDetailRow;
  preview: UpdateRoleAssessmentPreview;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Past either bound the body is clamped behind Show more, so a long draft
// cannot push the card's buttons out of view.
const BODY_CLAMP_MIN_CHARS = 280;
const BODY_CLAMP_MIN_LINES = 4;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The stack an up-front kind renders its rows in. */
function UpFrontRows({ children }: UpFrontRowsProps) {
  return <div className="flex flex-col gap-1.5">{children}</div>;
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

/** A status the change leaves, then the one it sets. */
function StatusChange({ from, to }: StatusChangeProps) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant="outline">{from}</Badge>
      <ArrowRight className="text-muted-foreground" />
      <Badge>{to}</Badge>
    </span>
  );
}

/** A value struck out, then what replaces it. */
function TextDiff({ from, to }: TextDiffProps) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground line-through">{from}</span>
      <ArrowRight className="text-muted-foreground" />
      <span className="font-medium">{to}</span>
    </span>
  );
}

// A note or a brief body is model-written text, so it is rendered as plain text
// under a rule, never as Markdown.
/** A drafted note or brief body, clamped behind Show more once it runs long. */
function DraftedBody({ body }: DraftedBodyProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong =
    body.length > BODY_CLAMP_MIN_CHARS ||
    body.split("\n").length > BODY_CLAMP_MIN_LINES;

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

// Deadlines read as relative to the confirm until one happens, then as the
// instants the confirm actually set.
/** When an issued assessment is due and when its invitation lapses. */
function IssueAssessmentFields({
  action,
  preview,
  viewer,
  timeZone,
}: IssueAssessmentFieldsProps) {
  const issued =
    action.outcome?.kind === CopilotActionKind.IssueAssessment
      ? action.outcome
      : null;
  const confirmWhen =
    viewer.access === CopilotThreadAccess.Author
      ? "after you confirm"
      : "after confirmation";
  return (
    <UpFrontRows>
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
            <span className="text-muted-foreground"> (assessment default)</span>
          </>
        ) : (
          `${pluralize(preview.dueInDays, "day")} ${confirmWhen}`
        )}
      </ActionFieldRow>
      <ActionFieldRow label="Invitation">
        {issued === null
          ? `Expires ${pluralize(preview.expiresInDays, "day")} ${confirmWhen}`
          : `Expires ${formatDateTime({
              value: new Date(issued.invitationExpiresAt),
              timeZone: timeZone ?? issued.timeZone,
            })}`}
      </ActionFieldRow>
      <p className="text-xs text-muted-foreground">
        No email is sent; share the link from the candidate page.
      </p>
    </UpFrontRows>
  );
}

/** The title, settings and body an assessment edit changes, each as a diff. */
function UpdateRoleAssessmentUpFront({ preview }: UpdateRoleAssessmentProps) {
  if (
    preview.title === null &&
    preview.settings === null &&
    preview.body === null
  ) {
    return null;
  }
  return (
    <UpFrontRows>
      {preview.title !== null && (
        <ActionFieldRow label="Title">
          <TextDiff from={preview.title.from} to={preview.title.to} />
        </ActionFieldRow>
      )}
      {preview.settings !== null && (
        <>
          <ActionFieldRow label="Given as">
            <TextDiff
              from={describeAssessmentSettings(preview.settings.from).join(
                " · ",
              )}
              to={describeAssessmentSettings(preview.settings.to).join(" · ")}
            />
          </ActionFieldRow>
          <p className="text-xs text-muted-foreground">
            Assessments already sent keep the settings they went out with.
          </p>
        </>
      )}
      {preview.body !== null && (
        <CopilotBriefBodyDiff from={preview.body.from} to={preview.body.to} />
      )}
    </UpFrontRows>
  );
}

/** One row of a new assessment's Details. */
function AddRoleAssessmentDetailRow({
  row,
  preview,
}: AddRoleAssessmentDetailRowProps) {
  const { settings } = preview;
  switch (row) {
    case CopilotActionDetailRow.SuccessCriteria:
      return <SuccessCriteriaRow successCriteria={preview.successCriteria} />;
    case CopilotActionDetailRow.FollowUp:
      return <FollowUpQuestionsRow questions={settings.followUp.questions} />;
    case CopilotActionDetailRow.Reference:
      return <CodeTaskReferenceRow reference={preview.codeTaskReference} />;
    case CopilotActionDetailRow.TaskType:
      return settings.codeTaskType === null ? null : (
        <ActionFieldRow label="Task">
          {CODE_TASK_TYPE_POLICIES[settings.codeTaskType].label}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Template:
      return (
        <ActionFieldRow label="Starts from">
          {preview.templateRepositoryFullName}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Stack:
      return (
        <ActionFieldRow label="Stack">
          {preview.stackTags.join(", ")}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Settings:
      return (
        <ActionFieldRow label="Given as">
          {describeAssessmentSettings(settings).join(" · ")}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Evals:
      return null;
  }
}

/** One row of an assessment edit's Details, showing the value it changes to. */
function UpdateRoleAssessmentDetailRow({
  row,
  preview,
}: UpdateRoleAssessmentDetailRowProps) {
  const { settings } = preview;
  switch (row) {
    case CopilotActionDetailRow.SuccessCriteria:
      return preview.successCriteria === null ? null : (
        <SuccessCriteriaRow successCriteria={preview.successCriteria.to} />
      );
    case CopilotActionDetailRow.FollowUp:
      return settings === null ? null : (
        <FollowUpQuestionsRow questions={settings.to.followUp.questions} />
      );
    case CopilotActionDetailRow.Reference:
      return preview.codeTaskReference === null ? null : (
        <CodeTaskReferenceRow reference={preview.codeTaskReference.to} />
      );
    case CopilotActionDetailRow.Evals:
      return settings === null ? null : (
        <ActionFieldRow label="Evals">
          <TextDiff
            from={describeEnabledEvals(settings.from.enabledEvals)}
            to={describeEnabledEvals(settings.to.enabledEvals)}
          />
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Template:
      return preview.templateRepository === null ? null : (
        <ActionFieldRow label="Starts from">
          {preview.templateRepository.to ?? (
            <span className="text-muted-foreground">A blank repository</span>
          )}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.Stack:
      return preview.stackTags === null ? null : (
        <ActionFieldRow label="Stack">
          {preview.stackTags.to.length === 0 ? (
            <span className="text-muted-foreground">Cleared</span>
          ) : (
            preview.stackTags.to.join(", ")
          )}
        </ActionFieldRow>
      );
    case CopilotActionDetailRow.TaskType:
    case CopilotActionDetailRow.Settings:
      return null;
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Null when the headline and context already say everything, so the card
// leaves no empty gap under them.
/** What a card shows under its headline: status badges, a drafted body, or the diffs that matter. */
export function ActionUpFront({
  action,
  viewer,
  timeZone,
}: ActionUpFrontProps) {
  const { preview } = action;
  switch (preview.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      return (
        <StatusChange
          from={ROLE_CANDIDATE_STATUS_LABELS[preview.fromStatus]}
          to={ROLE_CANDIDATE_STATUS_LABELS[preview.toStatus]}
        />
      );
    case CopilotActionKind.AddRoleCandidateNote:
      return <DraftedBody body={preview.body} />;
    case CopilotActionKind.CreateRole:
      return preview.description === null ? null : (
        <p className="line-clamp-2 text-sm text-foreground">
          {preview.description}
        </p>
      );
    case CopilotActionKind.IssueAssessment:
      return (
        <IssueAssessmentFields
          action={action}
          preview={preview}
          viewer={viewer}
          timeZone={timeZone}
        />
      );
    case CopilotActionKind.UpdateRole:
      return (
        <UpFrontRows>
          {preview.name !== null && (
            <ActionFieldRow label="Name">
              <TextDiff
                from={preview.name.from ?? ""}
                to={preview.name.to ?? ""}
              />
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
              <TextDiff
                from={ROLE_CATEGORY_LABELS[preview.category.from]}
                to={ROLE_CATEGORY_LABELS[preview.category.to]}
              />
            </ActionFieldRow>
          )}
          {preview.status !== null && (
            <ActionFieldRow label="Status">
              <StatusChange
                from={ROLE_STATUS_LABELS[preview.status.from]}
                to={ROLE_STATUS_LABELS[preview.status.to]}
              />
            </ActionFieldRow>
          )}
        </UpFrontRows>
      );
    case CopilotActionKind.CancelAssessment:
      return (
        <UpFrontRows>
          <StatusChange
            from={ASSESSMENT_STATUS_LABELS[preview.fromStatus]}
            to={ASSESSMENT_STATUS_LABELS[AssessmentStatus.Cancelled]}
          />
          {preview.freezesRepository && (
            <p className="text-xs text-muted-foreground">
              {preview.fromStatus === AssessmentStatus.Ready
                ? "Freezes the repository before they start, so they keep read access only."
                : "Freezes the repository, so they can no longer push."}
            </p>
          )}
        </UpFrontRows>
      );
    case CopilotActionKind.CompleteAssessment:
      return (
        <StatusChange
          from={ASSESSMENT_STATUS_LABELS[AssessmentStatus.Submitted]}
          to={ASSESSMENT_STATUS_LABELS[AssessmentStatus.Completed]}
        />
      );
    case CopilotActionKind.AddRoleAssessment:
      return <DraftedBody body={preview.body} />;
    case CopilotActionKind.UpdateRoleAssessment:
      return <UpdateRoleAssessmentUpFront preview={preview} />;
    case CopilotActionKind.SetRoleAssessmentStatus:
      return (
        <UpFrontRows>
          <StatusChange
            from={ROLE_ASSESSMENT_STATUS_LABELS[preview.from]}
            to={ROLE_ASSESSMENT_STATUS_LABELS[preview.to]}
          />
          {preview.to === RoleAssessmentStatus.Active && (
            <p className="text-xs text-muted-foreground">
              {preview.roleName} can send it to candidates once it is published.
            </p>
          )}
        </UpFrontRows>
      );
    case CopilotActionKind.ShortlistCandidate:
    case CopilotActionKind.RemoveRoleAssessment:
      return null;
  }
}

/** The rows a card folds behind its Details toggle; only assessment setups have any. */
export function ActionDetails({ preview }: ActionDetailsProps) {
  const entries = toCopilotActionDetailEntries(preview);
  switch (preview.kind) {
    case CopilotActionKind.AddRoleAssessment:
      return entries.map(({ row }) => (
        <AddRoleAssessmentDetailRow key={row} row={row} preview={preview} />
      ));
    case CopilotActionKind.UpdateRoleAssessment:
      return entries.map(({ row }) => (
        <UpdateRoleAssessmentDetailRow key={row} row={row} preview={preview} />
      ));
    default:
      return null;
  }
}
