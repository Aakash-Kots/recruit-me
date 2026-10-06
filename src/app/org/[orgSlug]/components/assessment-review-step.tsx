"use client";

import { PencilSimple, Warning } from "@phosphor-icons/react";
import { BriefPreviewDialog } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview-dialog";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_SETUP_CHAPTER_LABELS,
  ASSESSMENT_SETUP_STEP_LABELS,
} from "@/lib/constants/assessments";
import { SUCCESS_CRITERION_PRIORITY_LABELS } from "@/lib/constants/success-criteria";
import {
  AssessmentSetupChapter,
  AssessmentSetupStep,
} from "@/lib/enums/assessments";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";
import { describeAssessmentSetupStep } from "@/lib/helpers/assessments/describe-assessment-setup-step";
import { describeCodeTaskReference } from "@/lib/helpers/assessments/describe-code-task-reference";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  VoiceCallExercise,
} from "@/lib/schemas";
import type {
  AssessmentSetupBriefDraft,
  AssessmentSetupChapterLayout,
} from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentReviewStepProps = {
  /** The pages walked before this one, each shown as a group of rows. */
  chapters: readonly AssessmentSetupChapterLayout[];
  workspaceName: string;
  settings: RoleAssessmentSettings;
  title: string;
  exercise: VoiceCallExercise | null;
  brief: AssessmentSetupBriefDraft;
  /** A code assessment's grader reference; null when none is written. */
  reference: CodeTaskReference | null;
  /** A code assessment's criteria as they would save; empty for a simulation. */
  successCriteria: readonly RoleAssessmentSuccessCriterion[];
  /** Why it can't be published yet; null when it can. */
  publishBlocker: string | null;
  onEdit: (chapter: AssessmentSetupChapter) => void;
};

type ReviewChapterProps = Omit<
  AssessmentReviewStepProps,
  "chapters" | "publishBlocker"
> & {
  layout: AssessmentSetupChapterLayout;
};

type ReviewRowValueProps = {
  step: AssessmentSetupStep;
  settings: RoleAssessmentSettings;
  title: string;
  exercise: VoiceCallExercise | null;
  brief: AssessmentSetupBriefDraft;
  reference: CodeTaskReference | null;
  successCriteria: readonly RoleAssessmentSuccessCriterion[];
  onEdit: (chapter: AssessmentSetupChapter) => void;
};

type ReviewCriteriaValueProps = {
  successCriteria: readonly RoleAssessmentSuccessCriterion[];
  onEdit: (chapter: AssessmentSetupChapter) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// None is allowed, but the Outcomes card has nothing to report without them,
// so the review says so and offers the way back.
function ReviewCriteriaValue({
  successCriteria,
  onEdit,
}: ReviewCriteriaValueProps) {
  if (successCriteria.length === 0) {
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="text-muted-foreground text-pretty">
          No success criteria: the Outcomes card will be empty
        </span>
        <Button
          type="button"
          variant="link"
          size="xs"
          className="h-auto cursor-pointer px-0"
          onClick={() => onEdit(AssessmentSetupChapter.Brief)}
        >
          Add criteria
        </Button>
      </div>
    );
  }

  return (
    <ol className="flex list-decimal flex-col gap-1 pl-5">
      {successCriteria.map((criterion, index) => (
        <li key={index} className="text-pretty">
          {criterion.text}
          <span className="text-muted-foreground text-xs">
            {" "}
            · {SUCCESS_CRITERION_PRIORITY_LABELS[criterion.priority]}
          </span>
        </li>
      ))}
    </ol>
  );
}

// Evals, the follow-up, the criteria and the brief are spelt out in full here,
// where the stepper has no room to say anything at all.
function ReviewRowValue({
  step,
  settings,
  title,
  exercise,
  brief,
  reference,
  successCriteria,
  onEdit,
}: ReviewRowValueProps) {
  if (step === AssessmentSetupStep.Evals) {
    const enabledEvals = toAssessmentEvals(settings.enabledEvals);
    return enabledEvals.length === 0
      ? "None: submissions won't be judged"
      : enabledEvals
          .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label)
          .join(" · ");
  }

  if (step === AssessmentSetupStep.Criteria) {
    return (
      <ReviewCriteriaValue successCriteria={successCriteria} onEdit={onEdit} />
    );
  }

  if (step === AssessmentSetupStep.Reference) {
    return (
      <div className="flex flex-col gap-1">
        <span>
          {reference === null
            ? "Not written yet"
            : describeCodeTaskReference(reference)}
        </span>
        <span className="text-muted-foreground text-xs">
          Grader only: the candidate never sees it
        </span>
      </div>
    );
  }

  if (step === AssessmentSetupStep.Brief) {
    const readiness = assessBriefReadiness({ title, body: brief.body });
    const metCount = readiness.filter((item) => item.isMet).length;
    return (
      <div className="flex flex-col gap-1">
        <span>
          {brief.body.trim() === ""
            ? "Not written yet"
            : `${metCount} of ${readiness.length} checks met`}
        </span>
        <span className="text-muted-foreground text-xs">
          {brief.stackTags.length === 0
            ? "No stack named"
            : brief.stackTags.join(" · ")}
          {" · "}
          {brief.templateRepositoryFullName === ""
            ? "Blank repository"
            : brief.templateRepositoryFullName}
        </span>
      </div>
    );
  }

  const summary = describeAssessmentSetupStep({
    step,
    settings,
    title,
    exercise,
    successCriteria,
  });
  if (step !== AssessmentSetupStep.FollowUp || !settings.followUp.enabled)
    return summary;

  return (
    <div className="flex flex-col gap-2">
      <span>Recorded · {summary}</span>
      <ol className="text-muted-foreground flex list-decimal flex-col gap-1 pl-5">
        {settings.followUp.questions.map((question, index) => (
          <li key={index} className="text-pretty">
            {question.prompt}
            <span className="font-mono text-xs">
              {" "}
              · ~{question.suggestedMinutes} min
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ReviewChapter({
  layout,
  workspaceName,
  settings,
  title,
  exercise,
  brief,
  reference,
  successCriteria,
  onEdit,
}: ReviewChapterProps) {
  const chapterLabel = ASSESSMENT_SETUP_CHAPTER_LABELS[layout.chapter];

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title={chapterLabel}
        actions={
          <div className="flex items-center gap-1">
            {layout.steps.includes(AssessmentSetupStep.Brief) ? (
              <BriefPreviewDialog
                workspaceName={workspaceName}
                title={title}
                body={brief.body}
                stackTags={brief.stackTags}
                successCriteria={successCriteria}
                settings={settings}
              />
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label={`Edit ${chapterLabel.toLowerCase()}`}
              className="text-muted-foreground cursor-pointer"
              onClick={() => onEdit(layout.chapter)}
            >
              <PencilSimple aria-hidden />
              Edit
            </Button>
          </div>
        }
      />
      <ListBoxRows>
        {layout.steps.map((step) => (
          <div key={step} className="flex items-start gap-4 px-4 py-3">
            <span className="text-muted-foreground w-24 shrink-0 pt-0.5 text-sm">
              {ASSESSMENT_SETUP_STEP_LABELS[step]}
            </span>
            <div className="min-w-0 flex-1 pt-0.5 text-sm">
              <ReviewRowValue
                step={step}
                settings={settings}
                title={title}
                exercise={exercise}
                brief={brief}
                reference={reference}
                successCriteria={successCriteria}
                onEdit={onEdit}
              />
            </div>
          </div>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The last page of assessment setup: every earlier choice grouped by page, each with a way back to change it. */
export function AssessmentReviewStep({
  chapters,
  publishBlocker,
  ...chapterProps
}: AssessmentReviewStepProps) {
  return (
    <div className="flex flex-col gap-4">
      {publishBlocker === null ? null : (
        <AlertBanner tone={StatusTone.Amber} icon={Warning}>
          {publishBlocker}. You can still save it as a draft.
        </AlertBanner>
      )}
      {chapters.map((layout) => (
        <ReviewChapter key={layout.chapter} layout={layout} {...chapterProps} />
      ))}
    </div>
  );
}
