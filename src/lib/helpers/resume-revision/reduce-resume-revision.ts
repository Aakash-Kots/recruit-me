import {
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
} from "@/lib/enums/resume-revision";
import { applySuggestionToDraft } from "@/lib/helpers/resume-revision/apply-suggestion-to-draft";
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
    case ResumeRevisionDispatchKind.StartAnalysis: {
      if (state.phase !== ResumeRevisionPhase.Viewing) return state;
      return { ...state, phase: ResumeRevisionPhase.Analysing, errorMessage: null };
    }

    case ResumeRevisionDispatchKind.AnalysisSucceeded: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Suggested,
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

    case ResumeRevisionDispatchKind.BeginEditing: {
      return { ...state, phase: ResumeRevisionPhase.Editing, errorMessage: null };
    }

    // Only where there is an analysis to return to: reached from the edit form,
    // which is entered from the suggestions screen in the first place.
    case ResumeRevisionDispatchKind.ReviewSuggestions: {
      if (state.analysis === null) return state;
      return {
        ...state,
        phase: ResumeRevisionPhase.Suggested,
        errorMessage: null,
      };
    }

    case ResumeRevisionDispatchKind.ApplySuggestion: {
      const alreadyApplied = state.appliedSuggestionIds.includes(
        dispatch.suggestion.id,
      );
      return {
        ...state,
        phase: ResumeRevisionPhase.Editing,
        draft: applySuggestionToDraft(state.draft, dispatch.suggestion),
        appliedSuggestionIds: alreadyApplied
          ? state.appliedSuggestionIds
          : [...state.appliedSuggestionIds, dispatch.suggestion.id],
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
      if (state.phase !== ResumeRevisionPhase.Editing) return state;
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
        phase: ResumeRevisionPhase.Editing,
        previewUrl: null,
        errorMessage: dispatch.message,
      };
    }

    case ResumeRevisionDispatchKind.BackToEditing: {
      return {
        ...state,
        phase: ResumeRevisionPhase.Editing,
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
