"use client";
import { useReducer } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Eye, MagnifyingGlass, Warning } from "@phosphor-icons/react";
import {
  applyResumeRevision,
  analyseResumeRevision,
  previewResumeRevision,
} from "@/app/dashboard/actions";
import { RevisionAppliedCard } from "@/app/dashboard/(shell)/resume/revise/components/revision-applied-card";
import { RevisionDocumentFrame } from "@/app/dashboard/(shell)/resume/revise/components/revision-document-frame";
import { RevisionPreviewFrame } from "@/app/dashboard/(shell)/resume/revise/components/revision-preview-frame";
import { RevisionReviewSurface } from "@/app/dashboard/(shell)/resume/revise/components/revision-review-surface";
import { RevisionStructurePanel } from "@/app/dashboard/(shell)/resume/revise/components/revision-structure-panel";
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
  ResumeRevisionHeader,
  ResumeRevisionState,
} from "@/lib/types/resume-revision";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionFlowProps = {
  revisionId: string | null;
  initialPhase: ResumeRevisionPhase;
  analysis: ResumeRevisionAnalysis | null;
  initialDraft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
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
  [ResumeRevisionPhase.Reviewing]: "review",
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
    header: props.header,
    revisionId: props.revisionId,
    analysis: props.analysis,
    draft: props.initialDraft,
    appliedSuggestions: [],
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
              onSkipToReview={() =>
                dispatch({ kind: ResumeRevisionDispatchKind.BeginReview })
              }
            />
          ) : null}

          {state.phase === ResumeRevisionPhase.Reviewing ? (
            <div className="flex flex-col gap-4">
              <RevisionReviewSurface
                draft={state.draft}
                header={state.header}
                analysis={state.analysis}
                appliedSuggestions={state.appliedSuggestions}
                onApplySuggestion={(suggestion) =>
                  dispatch({
                    kind: ResumeRevisionDispatchKind.ApplySuggestion,
                    suggestion,
                  })
                }
                onUndoSuggestion={(suggestionId) =>
                  dispatch({
                    kind: ResumeRevisionDispatchKind.UndoSuggestion,
                    suggestionId,
                  })
                }
                onEditBlock={(edit) =>
                  dispatch({
                    kind: ResumeRevisionDispatchKind.EditBlock,
                    anchor: edit.anchor,
                    text: edit.text,
                  })
                }
              />

              <RevisionStructurePanel
                draft={state.draft}
                onChangeDraft={(draft) =>
                  dispatch({
                    kind: ResumeRevisionDispatchKind.UpdateDraft,
                    draft,
                  })
                }
              />

              <div className="flex flex-wrap gap-2">
                <PrimaryCtaButton
                  type="button"
                  className="w-fit cursor-pointer"
                  onClick={handlePreview}
                >
                  <Eye weight="fill" />
                  Preview
                </PrimaryCtaButton>

                {state.analysis === null ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-fit cursor-pointer"
                    onClick={handleAnalyse}
                  >
                    <MagnifyingGlass weight="bold" />
                    Analyse my resume
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {state.phase === ResumeRevisionPhase.Previewing ||
          state.phase === ResumeRevisionPhase.Applying ? (
            <RevisionPreviewFrame
              previewUrl={state.previewUrl}
              isApplying={state.phase === ResumeRevisionPhase.Applying}
              onApply={handleApply}
              onBack={() =>
                dispatch({ kind: ResumeRevisionDispatchKind.BackToReview })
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
