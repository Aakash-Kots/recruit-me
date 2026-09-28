"use client";

import { GearSix, Info, PencilSimple, Plus } from "@phosphor-icons/react";
import { BriefBodyEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-body-editor";
import { BriefReadinessChecklist } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-readiness-checklist";
import { BriefTitleField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-title-field";
import { StackTagField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/template-repository-field";
import { RoleAssessmentSettingsDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-settings-dialog";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentStudioEditorProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
  draft: BriefEditorDraft;
  /** Once issued, edits wait for Publish and each publish is a new version. */
  isIssued: boolean;
  onDraftChange: (update: Partial<BriefEditorDraft>) => void;
};

type DeliverySettingsRowProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
};

type FollowUpQuestionsSectionProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Saved on their own rather than with the text: settings never bump the version
// (the follow-up questions do), and attempts already sent keep what they went out with.
/** How the role gives this assessment out, opening the settings dialog to change it. */
function DeliverySettingsRow({ organizationId, roleAssessment }: DeliverySettingsRowProps) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Delivery</span>
      <RoleAssessmentSettingsDialog
        organizationId={organizationId}
        roleAssessment={roleAssessment}
        trigger={
          <button
            type="button"
            aria-label="Delivery settings"
            className="border-border hover:bg-accent/40 flex w-fit cursor-pointer items-center gap-2 rounded-full border py-1 pr-2 pl-3 text-xs transition-colors"
          >
            <span className="text-muted-foreground font-mono">
              {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
            </span>
            <GearSix aria-hidden className="text-muted-foreground size-3.5" />
          </button>
        }
      />
    </div>
  );
}

// Read-only here, edited in the settings dialog's follow-up step, so the
// questions stay out of the brief's autosave and publish.
/** The recorded follow-up candidates answer after submitting, opening its settings step to change it. */
function FollowUpQuestionsSection({
  organizationId,
  roleAssessment,
}: FollowUpQuestionsSectionProps) {
  const { enabled, windowHours, questions } = roleAssessment.settings.followUp;
  const totalMinutes = questions.reduce(
    (total, question) => total + question.suggestedMinutes,
    0,
  );

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Recorded follow-up</span>
      {enabled ? (
        <>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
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
          <p className="text-muted-foreground text-xs">
            Due within {describeStartWindow(windowHours)} of submitting · ~
            {totalMinutes} min
          </p>
        </>
      ) : (
        <p className="text-muted-foreground text-xs">
          Off. Candidates finish when they submit.
        </p>
      )}
      <RoleAssessmentSettingsDialog
        organizationId={organizationId}
        roleAssessment={roleAssessment}
        initialStep={AssessmentSetupStep.FollowUp}
        trigger={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit cursor-pointer"
          >
            {enabled ? <PencilSimple aria-hidden /> : <Plus aria-hidden />}
            {enabled ? "Edit follow-up" : "Add a follow-up"}
          </Button>
        }
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The studio's editing pane: every part of the assessment, top to bottom as a candidate meets it. */
export function RoleAssessmentStudioEditor({
  organizationId,
  roleAssessment,
  draft,
  isIssued,
  onDraftChange,
}: RoleAssessmentStudioEditorProps) {
  const readiness = assessBriefReadiness({ title: draft.title, body: draft.body });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BriefTitleField
          value={draft.title}
          onChange={(title) => onDraftChange({ title })}
        />
        <StackTagField
          tags={[...draft.stackTags]}
          onChange={(stackTags) => onDraftChange({ stackTags })}
        />
        <BriefReadinessChecklist items={readiness} />
      </div>

      <BriefBodyEditor
        body={draft.body}
        onChange={(body) => onDraftChange({ body })}
      />

      <div className="border-border flex flex-col gap-6 border-t pt-6">
        <TemplateRepositoryField
          organizationId={organizationId}
          value={draft.templateRepositoryFullName}
          onChange={(templateRepositoryFullName) =>
            onDraftChange({ templateRepositoryFullName })
          }
        />
        <DeliverySettingsRow organizationId={organizationId} roleAssessment={roleAssessment} />
        <FollowUpQuestionsSection
          organizationId={organizationId}
          roleAssessment={roleAssessment}
        />
        {isIssued ? (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Info aria-hidden className="size-3.5 shrink-0" />
            Sent assessments keep their version number and read the new text.
          </p>
        ) : null}
      </div>
    </div>
  );
}
