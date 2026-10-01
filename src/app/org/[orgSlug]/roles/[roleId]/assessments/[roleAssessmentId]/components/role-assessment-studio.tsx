"use client";

import { Check, RocketLaunch, Warning } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useState } from "react";
import {
  publishWorkspaceRoleAssessment,
  setWorkspaceRoleAssessmentStatus,
} from "@/app/org/[orgSlug]/actions";
import { BriefPreviewDialog } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview-dialog";
import { RoleAssessmentStatusMenu } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-status-menu";
import { RoleAssessmentStudioEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-studio-editor";
import { SimulationPreviewDialog } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-preview-dialog";
import { SimulationTestCallSheet } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-test-call-sheet";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useRoleAssessmentAutosave } from "@/hooks/use-role-assessment-autosave";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
  ROLE_ASSESSMENT_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { SIMULATION_TIME_LIMIT_DEFAULT_MINUTES } from "@/lib/constants/simulations";
import {
  BriefAutosaveStatus,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { TourTarget } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";
import { hasUnsavedRoleAssessmentChanges } from "@/lib/helpers/assessments/has-unsaved-role-assessment-changes";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type {
  RoleAssessmentDetail,
  SavedRoleAssessmentContent,
} from "@/lib/types/roles";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";
import { TourAnchor } from "@/shared-components/tour-anchor";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentStudioProps = {
  organizationId: string;
  orgSlug: string;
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
  /** A publish or status change is still being confirmed. */
  isPending: boolean;
  onPublish: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The editor's starting draft for a saved role assessment. */
function toBriefEditorDraft(
  saved: SavedRoleAssessmentContent,
): BriefEditorDraft {
  return {
    title: saved.roleAssessment.title,
    body: saved.body,
    stackTags: saved.roleAssessment.stackTags,
    templateRepositoryFullName:
      saved.roleAssessment.templateRepositoryFullName ?? "",
    exercises: saved.roleAssessment.exercises,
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

// An unissued assessment autosaves, so once it is active there is nothing to publish and
// the meta line's dot says so. Only an issued assessment's edits wait on a new version.
/** The header's primary action: publish a draft, or publish an issued assessment's edits as a new version. */
function BriefPublishButton({
  status,
  version,
  isIssued,
  isDirty,
  isDisabled,
  isPending,
  onPublish,
}: BriefPublishButtonProps) {
  if (status === RoleAssessmentStatus.Archived) return null;

  const hasChangesToPublish = isIssued && isDirty;
  if (status === RoleAssessmentStatus.Active && !hasChangesToPublish)
    return null;

  const label = isDisabled
    ? "Add a title to publish"
    : status !== RoleAssessmentStatus.Active
      ? "Publish"
      : isPending
        ? "Publishing…"
        : `Publish changes (v${version + 1})`;

  return (
    <TourAnchor target={TourTarget.StudioPublish}>
      <GlassIconButton
        variant={GlassIconButtonVariant.Primary}
        label={label}
        disabled={isDisabled}
        onClick={onPublish}
      >
        <RocketLaunch aria-hidden />
      </GlassIconButton>
    </TourAnchor>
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
  orgSlug,
  workspaceName,
  detail,
  tabs,
}: RoleAssessmentStudioProps) {
  const incomingKey = `${detail.roleAssessment.version}:${detail.roleAssessment.status}:${detail.roleAssessment.updatedAt.toISOString()}`;
  const [state, setState] = useState<RoleAssessmentStudioState>(() => ({
    serverKey: incomingKey,
    saved: detail,
    draft: toBriefEditorDraft(detail),
    seed: 0,
  }));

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
  const {
    state: status,
    commit,
    isPending,
  } = useOptimisticAction(roleAssessment.status);
  // The server stamps the hash when a Test call starts without touching the row's
  // version, so no refresh brings it back; the studio remembers it here.
  const [testedHash, setTestedHash] = useState<string | null>(null);
  const lastTestedHash = testedHash ?? roleAssessment.exercisesLastTestedHash;
  const [testExercise] = draft.exercises ?? [];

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

  function handleStatusChange(next: RoleAssessmentStatus) {
    commit({
      apply: () => next,
      action: () =>
        setWorkspaceRoleAssessmentStatus({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          status: next,
        }),
    });
  }

  // A pending autosave lands before the publish, so the two never race; the
  // new version is read from the published copy, not guessed.
  function handlePublish() {
    const templateRepositoryFullName = draft.templateRepositoryFullName.trim();
    commit({
      apply: () => RoleAssessmentStatus.Active,
      action: async () => {
        await autosave.flush();
        return publishWorkspaceRoleAssessment({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          title: draft.title,
          body: draft.body,
          stackTags: [...draft.stackTags],
          templateRepositoryFullName:
            templateRepositoryFullName === ""
              ? null
              : templateRepositoryFullName,
          exercises: draft.exercises ?? undefined,
        });
      },
      onSuccess: (published) =>
        setState((current) => ({ ...current, saved: published })),
    });
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title={hasTitle ? draft.title.trim() : ROLE_ASSESSMENT_UNTITLED_TITLE}
        status={{
          tone: ROLE_ASSESSMENT_STATUS_TONES[status],
          label: ROLE_ASSESSMENT_STATUS_LABELS[status],
        }}
        meta={
          <span className="flex items-center gap-2">
            <span className="font-mono text-xs">v{roleAssessment.version}</span>
            <BriefSaveStatus
              isIssued={isIssued}
              isDirty={isDirty}
              hasTitle={hasTitle}
              autosaveStatus={autosave.status}
              onRetry={() => void autosave.flush()}
            />
          </span>
        }
        actions={
          <>
            {draft.exercises === null ? (
              <BriefPreviewDialog
                workspaceName={workspaceName}
                title={draft.title}
                body={draft.body}
                stackTags={draft.stackTags}
                settings={roleAssessment.settings}
              />
            ) : (
              <SimulationPreviewDialog
                workspaceName={workspaceName}
                title={draft.title}
                exercises={draft.exercises}
                settings={roleAssessment.settings}
              />
            )}
            {testExercise === undefined ? null : (
              <SimulationTestCallSheet
                organizationId={organizationId}
                roleAssessmentId={roleAssessment.id}
                exercise={testExercise}
                isDisabled={
                  listSimulationExerciseGaps({
                    exercise: testExercise,
                    timeLimitMinutes:
                      roleAssessment.settings.timeLimitMinutes ??
                      SIMULATION_TIME_LIMIT_DEFAULT_MINUTES,
                  }).length > 0
                }
                onTested={setTestedHash}
              />
            )}
            <BriefPublishButton
              status={status}
              version={roleAssessment.version}
              isIssued={isIssued}
              isDirty={isDirty}
              isDisabled={!hasTitle}
              isPending={isPending}
              onPublish={handlePublish}
            />
            <RoleAssessmentStatusMenu
              status={status}
              onStatusChange={handleStatusChange}
            />
          </>
        }
        tabs={tabs}
      />
      <RoleAssessmentStudioEditor
        key={state.seed}
        organizationId={organizationId}
        orgSlug={orgSlug}
        roleAssessment={roleAssessment}
        draft={draft}
        isIssued={isIssued}
        lastTestedHash={lastTestedHash}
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
