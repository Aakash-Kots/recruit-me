"use client";

import { GearSix, Info, PencilSimple, Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { BriefBodyEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-body-editor";
import { BriefReadinessChecklist } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-readiness-checklist";
import { BriefTitleField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-title-field";
import { StackTagField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/template-repository-field";
import { AssessmentSetupStep, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { buildOrgRoleAssessmentSettingsRoute } from "@/lib/helpers/routes/build-org-route";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentStudioEditorProps = {
  organizationId: string;
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  draft: BriefEditorDraft;
  /** Once issued, edits wait for Publish and each publish is a new version. */
  isIssued: boolean;
  onDraftChange: (update: Partial<BriefEditorDraft>) => void;
};

type DeliverySettingsRowProps = {
  roleAssessment: RoleAssessmentSummary;
  /** The settings page, or null for an archived assessment, which can't be changed. */
  settingsHref: string | null;
};

type FollowUpQuestionsSectionProps = {
  roleAssessment: RoleAssessmentSummary;
  /** The settings page opened on the follow-up step, or null when it can't be changed. */
  settingsHref: string | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Saved on their own rather than with the text: settings never bump the version
// (the follow-up questions do), and attempts already sent keep what they went out with.
/** How the role gives this assessment out, linking to its settings page to change it. */
function DeliverySettingsRow({ roleAssessment, settingsHref }: DeliverySettingsRowProps) {
  const summary = (
    <span className="text-muted-foreground font-mono">
      {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
    </span>
  );

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Delivery</span>
      {settingsHref === null ? (
        <span className="text-xs">{summary}</span>
      ) : (
        <Link
          href={settingsHref}
          aria-label="Delivery settings"
          className="border-border hover:bg-accent/40 flex w-fit cursor-pointer items-center gap-2 rounded-full border py-1 pr-2 pl-3 text-xs transition-colors"
        >
          {summary}
          <GearSix aria-hidden className="text-muted-foreground size-3.5" />
        </Link>
      )}
    </div>
  );
}

// Read-only here, edited on the settings page's follow-up step, so the
// questions stay out of the brief's autosave and publish.
/** The recorded follow-up candidates answer after submitting, opening its settings step to change it. */
function FollowUpQuestionsSection({
  roleAssessment,
  settingsHref,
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
      {settingsHref === null ? null : (
        <Button asChild variant="outline" size="sm" className="w-fit cursor-pointer">
          <Link href={settingsHref}>
            {enabled ? <PencilSimple aria-hidden /> : <Plus aria-hidden />}
            {enabled ? "Edit follow-up" : "Add a follow-up"}
          </Link>
        </Button>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The studio's editing pane: every part of the assessment, top to bottom as a candidate meets it. */
export function RoleAssessmentStudioEditor({
  organizationId,
  orgSlug,
  roleAssessment,
  draft,
  isIssued,
  onDraftChange,
}: RoleAssessmentStudioEditorProps) {
  const readiness = assessBriefReadiness({ title: draft.title, body: draft.body });
  const isArchived = roleAssessment.status === RoleAssessmentStatus.Archived;
  const settingsRoute = {
    slug: orgSlug,
    roleId: roleAssessment.roleId,
    roleAssessmentId: roleAssessment.id,
  };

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
        <DeliverySettingsRow
          roleAssessment={roleAssessment}
          settingsHref={isArchived ? null : buildOrgRoleAssessmentSettingsRoute(settingsRoute)}
        />
        <FollowUpQuestionsSection
          roleAssessment={roleAssessment}
          settingsHref={
            isArchived
              ? null
              : buildOrgRoleAssessmentSettingsRoute({
                  ...settingsRoute,
                  step: AssessmentSetupStep.FollowUp,
                })
          }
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
