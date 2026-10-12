"use client";

import { type ReactNode, useState } from "react";
import { AssessmentAiKeyFields } from "@/app/org/[orgSlug]/components/assessment-ai-key-fields";
import { AssessmentBriefStep } from "@/app/org/[orgSlug]/components/assessment-brief-step";
import { AssessmentCriteriaStep } from "@/app/org/[orgSlug]/components/assessment-criteria-step";
import { AssessmentEnvironmentFields } from "@/app/org/[orgSlug]/components/assessment-environment-fields";
import { AssessmentEvalFields } from "@/app/org/[orgSlug]/components/assessment-eval-fields";
import { AssessmentFollowUpFields } from "@/app/org/[orgSlug]/components/assessment-follow-up-fields";
import { AssessmentFormatStep } from "@/app/org/[orgSlug]/components/assessment-format-step";
import { AssessmentNameStep } from "@/app/org/[orgSlug]/components/assessment-name-step";
import { AssessmentRankingFields } from "@/app/org/[orgSlug]/components/assessment-ranking-fields";
import { AssessmentReferenceStep } from "@/app/org/[orgSlug]/components/assessment-reference-step";
import { AssessmentReviewStep } from "@/app/org/[orgSlug]/components/assessment-review-step";
import { AssessmentScenarioStep } from "@/app/org/[orgSlug]/components/assessment-scenario-step";
import { AssessmentTaskTypeStep } from "@/app/org/[orgSlug]/components/assessment-task-type-step";
import { AssessmentTimingFields } from "@/app/org/[orgSlug]/components/assessment-timing-fields";
import { AssessmentTypeStep } from "@/app/org/[orgSlug]/components/assessment-type-step";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { SIMULATION_TIME_LIMIT_DEFAULT_MINUTES } from "@/lib/constants/simulations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentFormat,
  AssessmentKind,
  type AssessmentSetupChapter,
  AssessmentSetupMode,
  AssessmentSetupStep,
  type CodeTaskType,
} from "@/lib/enums/assessments";
import { describeAssessmentSetupStep } from "@/lib/helpers/assessments/describe-assessment-setup-step";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  VoiceCallExercise,
} from "@/lib/schemas";
import type {
  AssessmentSetupBriefDraft,
  AssessmentSetupChapterLayout,
  RoleAssessmentSettingsDraft,
  SuccessCriterionDraft,
} from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupSectionProps = {
  step: AssessmentSetupStep;
  mode: AssessmentSetupMode;
  /** What is wrong with what this section edits; null when nothing. Holds a folded section open. */
  error: string | null;
  organizationId: string;
  roleId: string;
  workspaceName: string;
  draft: RoleAssessmentSettingsDraft;
  /** The draft parsed, for summaries and the review; null while it has a problem. */
  settings: RoleAssessmentSettings | null;
  title: string;
  /** A simulation's exercise as picked so far; null for a coding task or before a pick. */
  exercise: VoiceCallExercise | null;
  brief: AssessmentSetupBriefDraft;
  /** A code assessment's grader reference as written so far; null before any of it is. */
  reference: CodeTaskReference | null;
  /** A code assessment's success criteria as written so far; empty for a simulation. */
  criteria: readonly SuccessCriterionDraft[];
  /** The criteria as they would save, with blank rows dropped. */
  successCriteria: RoleAssessmentSuccessCriterion[];
  savedFormat: AssessmentFormat | null;
  heldAiKeyProviders: readonly AiKeyProvider[];
  aiKeySettingsHref: string;
  /** The pages before the review, which it lists. */
  reviewedChapters: readonly AssessmentSetupChapterLayout[];
  /** Why it can't be published yet; null when it can. */
  publishBlocker: string | null;
  onDraftChange: (next: RoleAssessmentSettingsDraft) => void;
  onTitleChange: (next: string) => void;
  onKindPick: (kind: AssessmentKind) => void;
  onTaskTypePick: (codeTaskType: CodeTaskType) => void;
  onReferenceChange: (next: CodeTaskReference) => void;
  onExerciseChange: (next: VoiceCallExercise | null) => void;
  onBriefChange: (update: Partial<AssessmentSetupBriefDraft>) => void;
  onCriteriaChange: (next: SuccessCriterionDraft[]) => void;
  onEditChapter: (chapter: AssessmentSetupChapter) => void;
};

type SectionCopy = {
  title: string;
  /** Null when the page heading already says it. */
  description: string | null;
};

type SectionCopyInput = {
  mode: AssessmentSetupMode;
  step: AssessmentSetupStep;
  kind: AssessmentKind;
  format: AssessmentFormat;
};

type SectionHeadingProps = SectionCopy;

type FoldedSectionProps = {
  copy: SectionCopy;
  /** What the section is set to, shown while it is folded; null when it can't be said yet. */
  summary: string | null;
  error: string | null;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Settings most assessments keep as they start, folded to one line each so the
// page reads as a summary until one needs changing.
const FOLDED_SETUP_STEPS: ReadonlySet<AssessmentSetupStep> = new Set([
  AssessmentSetupStep.Environment,
  AssessmentSetupStep.AiKeys,
  AssessmentSetupStep.Evals,
]);

const TIMING_TITLES: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]: "Set up the take-home",
  [AssessmentFormat.Timed]: "Set up the timed assessment",
};

const ENVIRONMENT_SECTION_COPY: SectionCopy = {
  title: "Where they work",
  description: "Candidates get setup instructions for this when they accept.",
};

const EVALS_SECTION_COPY: SectionCopy = {
  title: "What's judged",
  description:
    "Evals run on every submission. All are on unless you switch one off.",
};

const AI_KEYS_SECTION_COPY: SectionCopy = {
  title: "AI key",
  description:
    "Candidates get one key that spends on the workspace's provider keys. It stops at the deadline, on submission, or when the budget runs out.",
};

const CRITERIA_SECTION_COPY: SectionCopy = {
  title: "Success criteria",
  description:
    "Outcomes a good submission must show. The reviewer judges each one, and the candidate sees them.",
};

const FOLLOW_UP_SECTION_COPY: SectionCopy = {
  title: "Recorded follow-up",
  description:
    "After submitting, candidates answer your questions on camera in the workbench, on their own code, with no AI agent.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A step that fills its page on its own is named by the page heading instead.
function describeSectionCopy({
  mode,
  step,
  kind,
  format,
}: SectionCopyInput): SectionCopy | null {
  const isCreate = mode === AssessmentSetupMode.Create;
  switch (step) {
    case AssessmentSetupStep.Name:
      return {
        title: "What's it called?",
        description: "Candidates see this title.",
      };
    case AssessmentSetupStep.Format:
      return {
        title: "How should candidates take it?",
        description: isCreate ? "You can change it later." : null,
      };
    case AssessmentSetupStep.Timing:
      return {
        title:
          kind === AssessmentKind.Simulation
            ? "Set up the job simulation"
            : TIMING_TITLES[format],
        description: isCreate ? "Every attempt is sent with these." : null,
      };
    case AssessmentSetupStep.Environment:
      return ENVIRONMENT_SECTION_COPY;
    case AssessmentSetupStep.Evals:
      return EVALS_SECTION_COPY;
    case AssessmentSetupStep.AiKeys:
      return AI_KEYS_SECTION_COPY;
    case AssessmentSetupStep.FollowUp:
      return FOLLOW_UP_SECTION_COPY;
    case AssessmentSetupStep.Criteria:
      return CRITERIA_SECTION_COPY;
    case AssessmentSetupStep.Type:
    case AssessmentSetupStep.TaskType:
    case AssessmentSetupStep.Brief:
    case AssessmentSetupStep.Reference:
    case AssessmentSetupStep.Scenario:
    case AssessmentSetupStep.Review:
      return null;
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SectionHeading({ title, description }: SectionHeadingProps) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-base font-medium text-balance">{title}</h3>
      {description === null ? null : (
        <p className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      )}
    </div>
  );
}

// A section with a problem stays open, so it can't be folded away unfixed.
function FoldedSection({ copy, summary, error, children }: FoldedSectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isShownOpen = isOpen || error !== null;

  return (
    <Collapsible
      open={isShownOpen}
      onOpenChange={setIsOpen}
      className="border-border rounded-xl border"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-sm font-medium">{copy.title}</h3>
          {isShownOpen || summary === null ? null : (
            <p className="text-muted-foreground truncate text-sm">{summary}</p>
          )}
        </div>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={error !== null}
            className="cursor-pointer"
          >
            {isShownOpen ? "Done" : "Change"}
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="border-border flex flex-col gap-4 border-t px-4 py-4">
        {copy.description === null ? null : (
          <p className="text-muted-foreground text-sm text-pretty">
            {copy.description}
          </p>
        )}
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One setup step as a section of its page: its fields, under a heading or folded to a summary line. */
export function AssessmentSetupSection({
  step,
  mode,
  error,
  organizationId,
  roleId,
  workspaceName,
  draft,
  settings,
  title,
  exercise,
  brief,
  reference,
  criteria,
  successCriteria,
  savedFormat,
  heldAiKeyProviders,
  aiKeySettingsHref,
  reviewedChapters,
  publishBlocker,
  onDraftChange,
  onTitleChange,
  onKindPick,
  onTaskTypePick,
  onReferenceChange,
  onExerciseChange,
  onBriefChange,
  onCriteriaChange,
  onEditChapter,
}: AssessmentSetupSectionProps) {
  const fieldProps = { value: draft, onChange: onDraftChange };
  const codeTaskType = resolveCodeTaskType(draft.codeTaskType);
  const codeTaskPolicy = CODE_TASK_TYPE_POLICIES[codeTaskType];

  let fields: ReactNode;
  switch (step) {
    case AssessmentSetupStep.Name:
      fields = <AssessmentNameStep value={title} onChange={onTitleChange} />;
      break;
    case AssessmentSetupStep.Type:
      fields = <AssessmentTypeStep onPick={onKindPick} />;
      break;
    case AssessmentSetupStep.TaskType:
      fields = (
        <AssessmentTaskTypeStep value={codeTaskType} onPick={onTaskTypePick} />
      );
      break;
    case AssessmentSetupStep.Reference:
      fields = (
        <AssessmentReferenceStep
          codeTaskType={codeTaskType}
          isTypeLocked={mode === AssessmentSetupMode.Edit}
          value={reference}
          onChange={onReferenceChange}
        />
      );
      break;
    case AssessmentSetupStep.Brief:
      fields = (
        <AssessmentBriefStep
          organizationId={organizationId}
          title={title}
          value={brief}
          requiredRepositoryReason={
            codeTaskPolicy.needsTemplateRepository
              ? `${codeTaskPolicy.requirementHint}.`
              : null
          }
          onChange={onBriefChange}
        />
      );
      break;
    case AssessmentSetupStep.Criteria:
      fields = (
        <AssessmentCriteriaStep
          organizationId={organizationId}
          roleId={roleId}
          title={title}
          brief={brief}
          codeTaskType={codeTaskType}
          codeTaskReference={reference}
          criteria={criteria}
          successCriteria={successCriteria}
          onChange={onCriteriaChange}
        />
      );
      break;
    case AssessmentSetupStep.Scenario:
      fields = (
        <AssessmentScenarioStep
          value={exercise}
          timeLimitMinutes={
            settings?.timeLimitMinutes ?? SIMULATION_TIME_LIMIT_DEFAULT_MINUTES
          }
          onChange={onExerciseChange}
        />
      );
      break;
    case AssessmentSetupStep.Format:
      fields = (
        <AssessmentFormatStep
          value={draft}
          savedFormat={savedFormat}
          onPick={onDraftChange}
        />
      );
      break;
    case AssessmentSetupStep.Timing:
      fields = <AssessmentTimingFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Environment:
      fields = <AssessmentEnvironmentFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Evals:
      fields = (
        <div className="flex flex-col gap-6">
          <AssessmentEvalFields {...fieldProps} />
          {draft.kind === AssessmentKind.Simulation ? null : (
            <AssessmentRankingFields {...fieldProps} />
          )}
        </div>
      );
      break;
    case AssessmentSetupStep.AiKeys:
      fields = (
        <AssessmentAiKeyFields
          {...fieldProps}
          heldAiKeyProviders={heldAiKeyProviders}
          settingsHref={aiKeySettingsHref}
        />
      );
      break;
    case AssessmentSetupStep.FollowUp:
      fields = <AssessmentFollowUpFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Review:
      fields =
        settings === null ? null : (
          <AssessmentReviewStep
            chapters={reviewedChapters}
            workspaceName={workspaceName}
            settings={settings}
            title={title}
            exercise={exercise}
            brief={brief}
            reference={reference}
            successCriteria={successCriteria}
            publishBlocker={publishBlocker}
            onEdit={onEditChapter}
          />
        );
      break;
  }

  const copy = describeSectionCopy({
    mode,
    step,
    kind: draft.kind,
    format: draft.format,
  });
  if (copy === null) return fields;

  return (
    <section className="flex flex-col gap-4">
      {FOLDED_SETUP_STEPS.has(step) ? (
        <FoldedSection
          copy={copy}
          summary={
            settings === null
              ? null
              : describeAssessmentSetupStep({
                  step,
                  settings,
                  title,
                  exercise,
                  successCriteria,
                })
          }
          error={error}
        >
          {fields}
        </FoldedSection>
      ) : (
        <>
          <SectionHeading title={copy.title} description={copy.description} />
          {fields}
        </>
      )}
    </section>
  );
}
