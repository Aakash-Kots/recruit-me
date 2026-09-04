import {
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
} from "@/lib/enums/resume-revision";
import { applySuggestionToDraft } from "@/lib/helpers/resume-revision/apply-suggestion-to-draft";
import { writeDraftBlockText } from "@/lib/helpers/resume-revision/write-draft-block-text";
import type {
  ResumeRevisionDispatch,
  ResumeRevisionState,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Advance the revise flow's state. Pure: no async, no ids, no side effects. */
export function reduceResumeRevision(
  state: ResumeRevisionState,
  dispatch: ResumeRevisionDispatch,
): ResumeRevisionState {
  switch (dispatch.kind) {
    // Re-runnable from Reviewing, not only Viewing: a rehydrated draft reaches
    // the document without an analysis, and Analyse is the only way to get one.
    case ResumeRevisionDispatchKind.StartAnalysis: {
      if (state.phase === ResumeRevisionPhase.Analysing) return state;
      return { ...state, phase: ResumeRevisionPhase.Analysing, errorMessage: null };
    }

    case ResumeRevisionDispatchKind.AnalysisSucceeded: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Reviewing,
        revisionId: dispatch.revisionId,
        analysis: dispatch.analysis,
        errorMessage: null,
      };
    }

    // Back to the document, not stranded on the overlay: a failed analysis is a
    // call the reader can make again, and the Analyse button lives on Viewing.
    case ResumeRevisionDispatchKind.AnalysisFailed: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Viewing,
        errorMessage: dispatch.message,
      };
    }

    case ResumeRevisionDispatchKind.BeginReview: {
      return { ...state, phase: ResumeRevisionPhase.Reviewing, errorMessage: null };
    }

    // Stays on Reviewing by design: accepting a suggestion edits the document the
    // reader is already looking at, so it must never navigate them off it.
    case ResumeRevisionDispatchKind.ApplySuggestion: {
      if (state.phase !== ResumeRevisionPhase.Reviewing) return state;
      const isApplied = state.appliedSuggestions.some(
        (entry) => entry.suggestionId === dispatch.suggestion.id,
      );
      if (isApplied) return state;

      const { draft, applied } = applySuggestionToDraft({
        draft: state.draft,
        header: state.header,
        suggestion: dispatch.suggestion,
      });
      if (applied === null) return state;
      return {
        ...state,
        draft,
        appliedSuggestions: [...state.appliedSuggestions, applied],
      };
    }

    case ResumeRevisionDispatchKind.UndoSuggestion: {
      const entry = state.appliedSuggestions.find(
        (applied) => applied.suggestionId === dispatch.suggestionId,
      );
      if (entry === undefined || entry.anchor === null) return state;
      return {
        ...state,
        draft: writeDraftBlockText({
          draft: state.draft,
          anchor: entry.anchor,
          text: entry.previousText ?? "",
        }),
        appliedSuggestions: state.appliedSuggestions.filter(
          (applied) => applied.suggestionId !== dispatch.suggestionId,
        ),
      };
    }

    case ResumeRevisionDispatchKind.EditBlock: {
      return {
        ...state,
        draft: writeDraftBlockText({
          draft: state.draft,
          anchor: dispatch.anchor,
          text: dispatch.text,
        }),
      };
    }

    case ResumeRevisionDispatchKind.UpdateDraft: {
      return { ...state, draft: dispatch.draft };
    }

    case ResumeRevisionDispatchKind.DismissError: {
      return { ...state, errorMessage: null };
    }

    // previewUrl cleared on the way in, so the frame shows its loading state
    // until the fresh render arrives rather than the previous render's bytes.
    case ResumeRevisionDispatchKind.StartPreview: {
      if (state.phase !== ResumeRevisionPhase.Reviewing) return state;
      return {
        ...state,
        phase: ResumeRevisionPhase.Previewing,
        previewUrl: null,
        errorMessage: null,
      };
    }

    case ResumeRevisionDispatchKind.PreviewReady: {
      if (state.phase !== ResumeRevisionPhase.Previewing) return state;
      return { ...state, previewUrl: dispatch.previewUrl };
    }

    case ResumeRevisionDispatchKind.PreviewFailed: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Reviewing,
        previewUrl: null,
        errorMessage: dispatch.message,
      };
    }

    case ResumeRevisionDispatchKind.BackToReview: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Reviewing,
        previewUrl: null,
        errorMessage: null,
      };
    }

    case ResumeRevisionDispatchKind.StartApply: {
      if (state.phase !== ResumeRevisionPhase.Previewing) return state;
      return { ...state, phase: ResumeRevisionPhase.Applying, errorMessage: null };
    }

    // Back to the preview, where "Set as current" lives, so a failed apply can be
    // retried without re-rendering the document the reader already approved.
    case ResumeRevisionDispatchKind.ApplyFailed: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Previewing,
        errorMessage: dispatch.message,
      };
    }

    case ResumeRevisionDispatchKind.ApplySucceeded: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Applied,
        appliedResumeId: dispatch.resumeId,
        errorMessage: null,
      };
    }
  }
}
