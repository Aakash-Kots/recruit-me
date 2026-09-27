"use client";

import { Info } from "@phosphor-icons/react";
import { BriefBodyEditor } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-body-editor";
import { BriefReadinessChecklist } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-readiness-checklist";
import { BriefTitleField } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-title-field";
import { BriefUsedByStrip } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-used-by-strip";
import { StackTagField } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/template-repository-field";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { BriefRoleAssessment, RoleName } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefStudioEditorProps = {
  organizationId: string;
  briefId: string;
  draft: BriefEditorDraft;
  /** Once issued, edits wait for Publish and each publish is a new version. */
  isIssued: boolean;
  isBusy: boolean;
  briefRoles: readonly BriefRoleAssessment[];
  availableRoles: readonly RoleName[];
  onDraftChange: (update: Partial<BriefEditorDraft>) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The studio's editing pane: every part of the brief, top to bottom as a candidate meets it. */
export function BriefStudioEditor({
  organizationId,
  briefId,
  draft,
  isIssued,
  isBusy,
  briefRoles,
  availableRoles,
  onDraftChange,
}: BriefStudioEditorProps) {
  const readiness = assessBriefReadiness({
    title: draft.title,
    body: draft.body,
    roleCount: briefRoles.length,
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BriefTitleField
          value={draft.title}
          isBusy={isBusy}
          onChange={(title) => onDraftChange({ title })}
        />
        <StackTagField
          tags={[...draft.stackTags]}
          isBusy={isBusy}
          onChange={(stackTags) => onDraftChange({ stackTags })}
        />
        <BriefReadinessChecklist items={readiness} />
      </div>

      <BriefBodyEditor
        body={draft.body}
        isBusy={isBusy}
        onChange={(body) => onDraftChange({ body })}
      />

      <div className="border-border flex flex-col gap-6 border-t pt-6">
        <TemplateRepositoryField
          organizationId={organizationId}
          value={draft.templateRepositoryFullName}
          isBusy={isBusy}
          onChange={(templateRepositoryFullName) =>
            onDraftChange({ templateRepositoryFullName })
          }
        />
        <BriefUsedByStrip
          organizationId={organizationId}
          briefId={briefId}
          briefRoles={briefRoles}
          availableRoles={availableRoles}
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
