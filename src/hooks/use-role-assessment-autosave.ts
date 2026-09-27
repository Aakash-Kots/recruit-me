"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { saveWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { ASSESSMENT_BRIEF_AUTOSAVE_DELAY_MS } from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { BriefAutosaveStatus } from "@/lib/enums/assessments";
import { hasUnsavedBriefChanges } from "@/lib/helpers/assessments/has-unsaved-brief-changes";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseBriefAutosaveInput = {
  organizationId: string;
  saved: AssessmentBriefDetail;
  draft: BriefEditorDraft;
  /** Off once the brief has been issued: its edits then wait for Publish. */
  isEnabled: boolean;
  onSaved: (detail: AssessmentBriefDetail) => void;
};

type BriefAutosave = {
  status: BriefAutosaveStatus;
  errorMessage: string | null;
  /** Saves now rather than after the delay, resolving once nothing is left unsaved. */
  flush: () => Promise<void>;
};

type LatestBriefAutosaveInput = {
  saved: AssessmentBriefDetail;
  draft: BriefEditorDraft;
  isEnabled: boolean;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Saves go one at a time: a save that starts while another is in flight waits
// for it, then re-reads the draft, so the last keystroke is always the last write.
/** Saves a never-issued brief's draft a moment after the author stops typing. */
export function useBriefAutosave({
  organizationId,
  saved,
  draft,
  isEnabled,
  onSaved,
}: UseBriefAutosaveInput): BriefAutosave {
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const latestRef = useRef<LatestBriefAutosaveInput>({ saved, draft, isEnabled });
  const inFlightRef = useRef<Promise<void> | null>(null);

  const isDirty = hasUnsavedBriefChanges({ saved, draft });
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
      const result = await saveWorkspaceBrief({
        organizationId,
        briefId: base.brief.id,
        title: next.title,
        body: next.body,
        stackTags: next.stackTags,
        templateRepositoryFullName:
          templateRepositoryFullName === "" ? null : templateRepositoryFullName,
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
      hasUnsavedBriefChanges({ saved: latest.saved, draft: latest.draft });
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
