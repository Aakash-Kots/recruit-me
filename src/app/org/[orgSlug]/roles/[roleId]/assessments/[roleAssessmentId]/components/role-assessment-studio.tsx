"use client";

import { Check, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { publishWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { BriefPreviewDialog } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview-dialog";
import { RoleAssessmentStatusMenu } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-status-menu";
import { RoleAssessmentStudioEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-studio-editor";
import { useRoleAssessmentAutosave } from "@/hooks/use-role-assessment-autosave";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
  ROLE_ASSESSMENT_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  BriefAutosaveStatus,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { hasUnsavedRoleAssessmentChanges } from "@/lib/helpers/assessments/has-unsaved-role-assessment-changes";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type {
  RoleAssessmentDetail,
  SavedRoleAssessmentContent,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentStudioProps = {
  organizationId: string;
  workspaceName: string;
  detail: RoleAssessmentDetail;
  /** The Assessment · Insights strip, left out until it has been sent. */
  tabs: ReactNode | undefined;
};

// `serverKey` marks the last server copy seen, so a refresh is noticed once;
// `seed` remounts the editor when that copy replaces what is on screen.
/** The studio's view of one role assessment: what is saved, what is on screen, and the editor's generation. */
type RoleAssessmentStudioState = {
  serverKey: string;
  saved: SavedRoleAssessmentContent;
  draft: BriefEditorDraft;
  seed: number;
};

type BriefSaveStatusProps = {
  isIssued: boolean;
  isDirty: boolean;
  hasTitle: boolean;
  autosaveStatus: BriefAutosaveStatus;
  onRetry: () => void;
};

type BriefPublishButtonProps = {
  status: RoleAssessmentStatus;
  version: number;
  isIssued: boolean;
  isDirty: boolean;
  isDisabled: boolean;
  isPublishing: boolean;
  onPublish: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The editor's starting draft for a saved role assessment. */
function toBriefEditorDraft(saved: SavedRoleAssessmentContent): BriefEditorDraft {
  return {
    title: saved.roleAssessment.title,
    body: saved.body,
    stackTags: saved.roleAssessment.stackTags,
    templateRepositoryFullName: saved.roleAssessment.templateRepositoryFullName ?? "",
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Where the on-screen edits stand: saving, saved, failed, or waiting for Publish. */
function BriefSaveStatus({
  isIssued,
  isDirty,
  hasTitle,
  autosaveStatus,
  onRetry,
}: BriefSaveStatusProps) {
  const className = "text-muted-foreground text-sm";

  if (!hasTitle) return <span className={className}>Add a title to save</span>;
  if (isIssued) {
    return isDirty ? (
      <span className={className}>Unpublished changes</span>
    ) : null;
  }

  switch (autosaveStatus) {
    case BriefAutosaveStatus.Idle:
      return null;
    case BriefAutosaveStatus.Pending:
    case BriefAutosaveStatus.Saving:
      return <span className={className}>Saving…</span>;
    case BriefAutosaveStatus.Saved:
      return (
        <span className={cn(className, "flex items-center gap-1")}>
          <Check aria-hidden className="size-3.5" />
          Saved
        </span>
      );
    case BriefAutosaveStatus.Failed:
      return (
        <span className="text-destructive flex items-center gap-1 text-sm">
          <Warning aria-hidden className="size-3.5" />
          Couldn&apos;t save ·
          <button
            type="button"
            className="cursor-pointer underline underline-offset-2"
            onClick={onRetry}
          >
            Retry
          </button>
        </span>
      );
  }
}

// An unissued assessment autosaves, so once it is active there is nothing left to publish.
/** The header's primary action: publish a draft, or publish an issued assessment's edits as a new version. */
function BriefPublishButton({
  status,
  version,
  isIssued,
  isDirty,
  isDisabled,
  isPublishing,
  onPublish,
}: BriefPublishButtonProps) {
  if (status === RoleAssessmentStatus.Archived) return null;

  const hasChangesToPublish = isIssued && isDirty;
  if (status === RoleAssessmentStatus.Active && !hasChangesToPublish) {
    return (
      <Button type="button" variant="outline" disabled>
        <Check aria-hidden />
        Published
      </Button>
    );
  }

  const label =
    status === RoleAssessmentStatus.Active
      ? `Publish changes (v${version + 1})`
      : "Publish";

  return (
    <Button
      type="button"
      disabled={isDisabled || isPublishing}
      className="cursor-pointer"
      onClick={onPublish}
    >
      {isPublishing ? "Publishing…" : label}
    </Button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A server copy with the same content as the saved one (an autosave, a status change)
// only updates what is saved; different content (another tab's edit) reseeds the editor.
/** One role assessment's studio: a live editor that autosaves a draft or publishes an issued one's edits. */
export function RoleAssessmentStudio({
  organizationId,
  workspaceName,
  detail,
  tabs,
}: RoleAssessmentStudioProps) {
  const router = useRouter();
  const incomingKey = `${detail.roleAssessment.version}:${detail.roleAssessment.status}:${detail.roleAssessment.updatedAt.toISOString()}`;
  const [state, setState] = useState<RoleAssessmentStudioState>(() => ({
    serverKey: incomingKey,
    saved: detail,
    draft: toBriefEditorDraft(detail),
    seed: 0,
  }));
  const [isPublishing, setIsPublishing] = useState(false);

  if (incomingKey !== state.serverKey) {
    const isSameContent = !hasUnsavedRoleAssessmentChanges({
      saved: state.saved,
      draft: toBriefEditorDraft(detail),
    });
    setState(
      isSameContent
        ? { ...state, serverKey: incomingKey, saved: detail }
        : {
            serverKey: incomingKey,
            saved: detail,
            draft: toBriefEditorDraft(detail),
            seed: state.seed + 1,
          },
    );
  }

  const { saved, draft } = state;
  const { roleAssessment } = saved;
  const isIssued = roleAssessment.firstIssuedAt !== null;
  const isDirty = hasUnsavedRoleAssessmentChanges({ saved, draft });
  const hasTitle = draft.title.trim() !== "";

  const autosave = useRoleAssessmentAutosave({
    organizationId,
    saved,
    draft,
    isEnabled: !isIssued,
    onSaved: (next) => setState((current) => ({ ...current, saved: next })),
  });

  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  async function handlePublish(): Promise<void> {
    setIsPublishing(true);
    try {
      await autosave.flush();
      const templateRepositoryFullName =
        draft.templateRepositoryFullName.trim();
      const result = await publishWorkspaceRoleAssessment({
        organizationId,
        roleAssessmentId: roleAssessment.id,
        title: draft.title,
        body: draft.body,
        stackTags: [...draft.stackTags],
        templateRepositoryFullName:
          templateRepositoryFullName === "" ? null : templateRepositoryFullName,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setState((current) => ({ ...current, saved: result.data }));
      router.refresh();
    } catch {
      toast.error(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsPublishing(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title={hasTitle ? draft.title.trim() : ROLE_ASSESSMENT_UNTITLED_TITLE}
        state={
          <>
            <StatePill
              tone={ROLE_ASSESSMENT_STATUS_TONES[roleAssessment.status]}
              label={ROLE_ASSESSMENT_STATUS_LABELS[roleAssessment.status]}
            />
            <span className="text-muted-foreground font-mono text-sm">
              v{roleAssessment.version}
            </span>
            <BriefSaveStatus
              isIssued={isIssued}
              isDirty={isDirty}
              hasTitle={hasTitle}
              autosaveStatus={autosave.status}
              onRetry={() => void autosave.flush()}
            />
          </>
        }
        actions={
          <>
            <BriefPreviewDialog
              workspaceName={workspaceName}
              title={draft.title}
              body={draft.body}
              stackTags={draft.stackTags}
              settings={roleAssessment.settings}
            />
            <BriefPublishButton
              status={roleAssessment.status}
              version={roleAssessment.version}
              isIssued={isIssued}
              isDirty={isDirty}
              isDisabled={!hasTitle}
              isPublishing={isPublishing}
              onPublish={() => void handlePublish()}
            />
            <RoleAssessmentStatusMenu
              organizationId={organizationId}
              roleAssessmentId={roleAssessment.id}
              status={roleAssessment.status}
            />
          </>
        }
        tabs={tabs}
      />
      <RoleAssessmentStudioEditor
        key={state.seed}
        organizationId={organizationId}
        roleAssessment={roleAssessment}
        draft={draft}
        isIssued={isIssued}
        isBusy={isPublishing}
        onDraftChange={(update) =>
          setState((current) => ({
            ...current,
            draft: { ...current.draft, ...update },
          }))
        }
      />
    </div>
  );
}
