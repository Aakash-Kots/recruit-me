"use client";

import { BriefBodyEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-body-editor";
import { BriefReadinessChecklist } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-readiness-checklist";
import { StackTagField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/template-repository-field";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";
import type { AssessmentSetupBriefDraft } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentBriefStepProps = {
  organizationId: string;
  /** The name given earlier in setup, which the readiness checklist counts. */
  title: string;
  value: AssessmentSetupBriefDraft;
  /** Why the task type needs a template repository; null when a blank one is fine. */
  requiredRepositoryReason: string | null;
  onChange: (update: Partial<AssessmentSetupBriefDraft>) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The title is left out, since it was named a chapter earlier.
/** The brief step of setting up a coding task: its stack, the brief itself and the starting repository. */
export function AssessmentBriefStep({
  organizationId,
  title,
  value,
  requiredRepositoryReason,
  onChange,
}: AssessmentBriefStepProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <StackTagField
          tags={[...value.stackTags]}
          onChange={(stackTags) => onChange({ stackTags })}
        />
        <BriefReadinessChecklist
          items={assessBriefReadiness({ title, body: value.body })}
        />
      </div>

      <BriefBodyEditor
        body={value.body}
        onChange={(body) => onChange({ body })}
      />

      <div className="border-border border-t pt-6">
        <TemplateRepositoryField
          organizationId={organizationId}
          value={value.templateRepositoryFullName}
          requiredReason={requiredRepositoryReason}
          onChange={(templateRepositoryFullName) =>
            onChange({ templateRepositoryFullName })
          }
        />
      </div>
    </div>
  );
}
