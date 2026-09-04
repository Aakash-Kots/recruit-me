"use client";
import { useReducer } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Warning } from "@phosphor-icons/react";
import {
  applyResumeRevision,
  analyseResumeRevision,
  previewResumeRevision,
} from "@/app/dashboard/actions";
import { RevisionAppliedCard } from "@/app/dashboard/resume/revise/components/revision-applied-card";
import { RevisionDocumentFrame } from "@/app/dashboard/resume/revise/components/revision-document-frame";
import { RevisionEditForm } from "@/app/dashboard/resume/revise/components/revision-edit-form";
import { RevisionPreviewFrame } from "@/app/dashboard/resume/revise/components/revision-preview-frame";
import { RevisionSuggestionList } from "@/app/dashboard/resume/revise/components/revision-suggestion-list";
import { RESUME_REVISION_PHASE_TRANSITION_SECONDS } from "@/lib/constants/resume-revision";
import {
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
} from "@/lib/enums/resume-revision";
import { reduceResumeRevision } from "@/lib/helpers/resume-revision/reduce-resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionDocument,
  ResumeRevisionState,
  ResumeRevisionSuggestion,
} from "@/lib/types/resume-revision";
import { Alert, AlertDescription } from "@/shadcn-components/alert";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionFlowProps = {
  revisionId: string | null;
  initialPhase: ResumeRevisionPhase;
  analysis: ResumeRevisionAnalysis | null;
  initialDraft: ResumeRevisionDraft;
  document: ResumeRevisionDocument;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One key per screen: Viewing and Analysing share the document, so the overlay
// appears in place; Previewing and Applying share the preview for the same reason.
const PHASE_SCREEN_KEYS: Record<ResumeRevisionPhase, string> = {
  [ResumeRevisionPhase.Viewing]: "document",
  [ResumeRevisionPhase.Analysing]: "document",
  [ResumeRevisionPhase.Suggested]: "suggested",
  [ResumeRevisionPhase.Editing]: "editing",
  [ResumeRevisionPhase.Previewing]: "preview",
  [ResumeRevisionPhase.Applying]: "preview",
  [ResumeRevisionPhase.Applied]: "applied",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Seed the reducer from the server's rehydrated revision, draft, and phase. */
function toInitialState(props: RevisionFlowProps): ResumeRevisionState {
  return {
    phase: props.initialPhase,
    revisionId: props.revisionId,
    analysis: props.analysis,
    draft: props.initialDraft,
    appliedSuggestionIds: [],
    previewUrl: null,
    appliedResumeId: null,
    errorMessage: null,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The whole revise surface: analyse, review, edit, preview, and set as current. */
export function RevisionFlow(props: RevisionFlowProps) {
  const prefersReducedMotion = useReducedMotion();
  const [state, dispatch] = useReducer(
    reduceResumeRevision,
    props,
    toInitialState,
  );

  async function handleAnalyse() {
    dispatch({ kind: ResumeRevisionDispatchKind.StartAnalysis });
    const result = await analyseResumeRevision({});
    if (result.ok) {
      dispatch({
        kind: ResumeRevisionDispatchKind.AnalysisSucceeded,
        revisionId: result.data.revisionId,
        analysis: result.data.analysis,
      });
      return;
    }
    dispatch({
      kind: ResumeRevisionDispatchKind.AnalysisFailed,
      message: result.error.message,
    });
  }

  function handleApplySuggestion(suggestion: ResumeRevisionSuggestion) {
    dispatch({ kind: ResumeRevisionDispatchKind.ApplySuggestion, suggestion });
  }

  function handleUpdateDraft(draft: ResumeRevisionDraft) {
    dispatch({ kind: ResumeRevisionDispatchKind.UpdateDraft, draft });
  }

  async function handlePreview() {
    if (state.revisionId === null) return;
    dispatch({ kind: ResumeRevisionDispatchKind.StartPreview });
    const result = await previewResumeRevision({
      revisionId: state.revisionId,
      draft: state.draft,
    });
    if (result.ok) {
      dispatch({
        kind: ResumeRevisionDispatchKind.PreviewReady,
        previewUrl: result.data.previewUrl,
      });
      return;
    }
    dispatch({
      kind: ResumeRevisionDispatchKind.PreviewFailed,
      message: result.error.message,
    });
  }

  async function handleApply() {
    if (state.revisionId === null) return;
    dispatch({ kind: ResumeRevisionDispatchKind.StartApply });
    const result = await applyResumeRevision({
      revisionId: state.revisionId,
      draft: state.draft,
    });
    if (result.ok) {
      dispatch({
        kind: ResumeRevisionDispatchKind.ApplySucceeded,
        resumeId: result.data.resumeId,
      });
      return;
    }
    dispatch({
      kind: ResumeRevisionDispatchKind.ApplyFailed,
      message: result.error.message,
    });
  }

  const transition = {
    duration: prefersReducedMotion
      ? 0
      : RESUME_REVISION_PHASE_TRANSITION_SECONDS,
    ease: "easeOut",
  } as const;

  return (
    <div className="flex flex-col gap-4">
      {state.errorMessage ? (
        <Alert variant="destructive">
          <Warning weight="fill" />
          <AlertDescription>{state.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={PHASE_SCREEN_KEYS[state.phase]}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={transition}
        >
          {state.phase === ResumeRevisionPhase.Viewing ||
          state.phase === ResumeRevisionPhase.Analysing ? (
            <RevisionDocumentFrame
              document={props.document}
              isAnalysing={state.phase === ResumeRevisionPhase.Analysing}
              onAnalyse={handleAnalyse}
            />
          ) : null}

          {state.phase === ResumeRevisionPhase.Suggested &&
          state.analysis !== null ? (
            <RevisionSuggestionList
              analysis={state.analysis}
              appliedSuggestionIds={state.appliedSuggestionIds}
              onApplySuggestion={handleApplySuggestion}
              onEdit={() =>
                dispatch({ kind: ResumeRevisionDispatchKind.BeginEditing })
              }
            />
          ) : null}

          {state.phase === ResumeRevisionPhase.Editing ? (
            <RevisionEditForm
              draft={state.draft}
              hasSuggestions={state.analysis !== null}
              onChangeDraft={handleUpdateDraft}
              onBackToSuggestions={() =>
                dispatch({ kind: ResumeRevisionDispatchKind.ReviewSuggestions })
              }
              onPreview={handlePreview}
            />
          ) : null}

          {state.phase === ResumeRevisionPhase.Previewing ||
          state.phase === ResumeRevisionPhase.Applying ? (
            <RevisionPreviewFrame
              previewUrl={state.previewUrl}
              isApplying={state.phase === ResumeRevisionPhase.Applying}
              onApply={handleApply}
              onBack={() =>
                dispatch({ kind: ResumeRevisionDispatchKind.BackToEditing })
              }
            />
          ) : null}

          {state.phase === ResumeRevisionPhase.Applied ? (
            <RevisionAppliedCard />
          ) : null}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
