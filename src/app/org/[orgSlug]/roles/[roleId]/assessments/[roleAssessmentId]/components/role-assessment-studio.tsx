"use client";

import { Check, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { publishWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { BriefPreviewDialog } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-preview-dialog";
import { BriefStatusMenu } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-status-menu";
import { BriefStudioEditor } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-studio-editor";
import { useBriefAutosave } from "@/hooks/use-brief-autosave";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_STATUS_TONES,
  ASSESSMENT_BRIEF_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  AssessmentBriefStatus,
  BriefAutosaveStatus,
} from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { hasUnsavedBriefChanges } from "@/lib/helpers/assessments/has-unsaved-brief-changes";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";
import type { BriefRoleAssessment, RoleName } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefStudioProps = {
  organizationId: string;
  workspaceName: string;
  detail: AssessmentBriefDetail;
  briefRoles: BriefRoleAssessment[];
  availableRoles: RoleName[];
  /** The Brief · Insights strip, left out until the brief has been sent. */
  tabs: ReactNode | undefined;
};

// `serverKey` marks the last server copy seen, so a refresh is noticed once;
// `seed` remounts the editor when that copy replaces what is on screen.
/** The studio's view of one brief: what is saved, what is on screen, and the editor's generation. */
type BriefStudioState = {
  serverKey: string;
  saved: AssessmentBriefDetail;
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
  status: AssessmentBriefStatus;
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

/** The editor's starting draft for a saved brief. */
function toBriefEditorDraft(detail: AssessmentBriefDetail): BriefEditorDraft {
  return {
    title: detail.brief.title,
    body: detail.body,
    stackTags: detail.brief.stackTags,
    templateRepositoryFullName: detail.brief.templateRepositoryFullName ?? "",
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

// An unissued brief autosaves, so once it is active there is nothing left to publish.
/** The header's primary action: publish a draft, or publish an issued brief's edits as a new version. */
function BriefPublishButton({
  status,
  version,
  isIssued,
  isDirty,
  isDisabled,
  isPublishing,
  onPublish,
}: BriefPublishButtonProps) {
  if (status === AssessmentBriefStatus.Archived) return null;

  const hasChangesToPublish = isIssued && isDirty;
  if (status === AssessmentBriefStatus.Active && !hasChangesToPublish) {
    return (
      <Button type="button" variant="outline" disabled>
        <Check aria-hidden />
        Published
      </Button>
    );
  }

  const label =
    status === AssessmentBriefStatus.Active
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
/** One brief's studio: a live editor that autosaves a draft or publishes an issued brief's edits. */
export function BriefStudio({
  organizationId,
  workspaceName,
  detail,
  briefRoles,
  availableRoles,
  tabs,
}: BriefStudioProps) {
  const router = useRouter();
  const incomingKey = `${detail.brief.version}:${detail.brief.status}:${detail.brief.updatedAt.toISOString()}`;
  const [state, setState] = useState<BriefStudioState>(() => ({
    serverKey: incomingKey,
    saved: detail,
    draft: toBriefEditorDraft(detail),
    seed: 0,
  }));
  const [isPublishing, setIsPublishing] = useState(false);

  if (incomingKey !== state.serverKey) {
    const isSameContent = !hasUnsavedBriefChanges({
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
  const { brief } = saved;
  const isIssued = brief.firstIssuedAt !== null;
  const isDirty = hasUnsavedBriefChanges({ saved, draft });
  const hasTitle = draft.title.trim() !== "";

  const autosave = useBriefAutosave({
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
      const result = await publishWorkspaceBrief({
        organizationId,
        briefId: brief.id,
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
        title={hasTitle ? draft.title.trim() : ASSESSMENT_BRIEF_UNTITLED_TITLE}
        state={
          <>
            <StatePill
              tone={ASSESSMENT_BRIEF_STATUS_TONES[brief.status]}
              label={ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
            />
            <span className="text-muted-foreground font-mono text-sm">
              v{brief.version}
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
              briefRoles={briefRoles}
            />
            <BriefPublishButton
              status={brief.status}
              version={brief.version}
              isIssued={isIssued}
              isDirty={isDirty}
              isDisabled={!hasTitle}
              isPublishing={isPublishing}
              onPublish={() => void handlePublish()}
            />
            <BriefStatusMenu
              organizationId={organizationId}
              briefId={brief.id}
              status={brief.status}
            />
          </>
        }
        tabs={tabs}
      />
      <BriefStudioEditor
        key={state.seed}
        organizationId={organizationId}
        briefId={brief.id}
        draft={draft}
        isIssued={isIssued}
        isBusy={isPublishing}
        briefRoles={briefRoles}
        availableRoles={availableRoles}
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
