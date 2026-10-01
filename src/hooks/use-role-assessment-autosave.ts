"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { saveWorkspaceRoleAssessmentContent } from "@/app/org/[orgSlug]/actions";
import { ASSESSMENT_BRIEF_AUTOSAVE_DELAY_MS } from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { BriefAutosaveStatus } from "@/lib/enums/assessments";
import { hasUnsavedRoleAssessmentChanges } from "@/lib/helpers/assessments/has-unsaved-role-assessment-changes";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseRoleAssessmentAutosaveInput = {
  organizationId: string;
  saved: SavedRoleAssessmentContent;
  draft: BriefEditorDraft;
  /** Off once the role assessment has been issued: its edits then wait for Publish. */
  isEnabled: boolean;
  onSaved: (detail: SavedRoleAssessmentContent) => void;
};

type RoleAssessmentAutosave = {
  status: BriefAutosaveStatus;
  errorMessage: string | null;
  /** Saves now rather than after the delay, resolving once nothing is left unsaved. */
  flush: () => Promise<void>;
};

type LatestRoleAssessmentAutosaveInput = {
  saved: SavedRoleAssessmentContent;
  draft: BriefEditorDraft;
  isEnabled: boolean;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Saves go one at a time: a save that starts while another is in flight waits
// for it, then re-reads the draft, so the last keystroke is always the last write.
/** Saves a never-issued role assessment's draft a moment after the author stops typing. */
export function useRoleAssessmentAutosave({
  organizationId,
  saved,
  draft,
  isEnabled,
  onSaved,
}: UseRoleAssessmentAutosaveInput): RoleAssessmentAutosave {
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const latestRef = useRef<LatestRoleAssessmentAutosaveInput>({ saved, draft, isEnabled });
  const inFlightRef = useRef<Promise<void> | null>(null);

  const isDirty = hasUnsavedRoleAssessmentChanges({ saved, draft });
  const isSaveable = isEnabled && isDirty && draft.title.trim() !== "";

  useEffect(() => {
    latestRef.current = { ...latestRef.current, saved, draft, isEnabled };
  }, [saved, draft, isEnabled]);

  async function saveLatest(): Promise<void> {
    const { saved: base, draft: next } = latestRef.current;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const templateRepositoryFullName = next.templateRepositoryFullName.trim();
      const result = await saveWorkspaceRoleAssessmentContent({
        organizationId,
        roleAssessmentId: base.roleAssessment.id,
        title: next.title,
        body: next.body,
        stackTags: next.stackTags,
        templateRepositoryFullName:
          templateRepositoryFullName === "" ? null : templateRepositoryFullName,
        exercises: next.exercises ?? undefined,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      latestRef.current = { ...latestRef.current, saved: result.data };
      onSaved(result.data);
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsSaving(false);
    }
  }

  async function flush(): Promise<void> {
    if (inFlightRef.current !== null) await inFlightRef.current;
    const latest = latestRef.current;
    const hasWork =
      latest.isEnabled &&
      latest.draft.title.trim() !== "" &&
      hasUnsavedRoleAssessmentChanges({ saved: latest.saved, draft: latest.draft });
    if (!hasWork) return;

    const request = saveLatest();
    inFlightRef.current = request;
    await request;
    inFlightRef.current = null;
  }

  const onAutosaveDue = useEffectEvent(() => {
    void flush();
  });

  useEffect(() => {
    if (!isSaveable) return;
    const timer = window.setTimeout(onAutosaveDue, ASSESSMENT_BRIEF_AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, isSaveable]);

  const status = !isEnabled
    ? BriefAutosaveStatus.Idle
    : isSaving
      ? BriefAutosaveStatus.Saving
      : errorMessage !== null
        ? BriefAutosaveStatus.Failed
        : isDirty
          ? BriefAutosaveStatus.Pending
          : BriefAutosaveStatus.Saved;

  return { status, errorMessage, flush };
}
