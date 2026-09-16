import { create } from "zustand";
import {
  EMPTY_ASSESSMENT_CHAT_STATE,
  reduceAssessmentChat,
} from "@/lib/helpers/recruiter-chat/reduce-assessment-chat";
import type {
  AssessmentChatDispatch,
  AssessmentChatState,
} from "@/lib/types/recruiter-chat";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatStore = AssessmentChatState & {
  dispatch: (action: AssessmentChatDispatch) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// A thin wrapper over the pure reducer: the socket hook owns every transition, so
// the store only holds the one thread the overlay is showing and folds dispatches.
/** The recruiter chat state for the assessment overlay, folded by the pure reducer. */
export const useAssessmentChatStore = create<AssessmentChatStore>((set) => ({
  ...EMPTY_ASSESSMENT_CHAT_STATE,
  dispatch: (action) => set((state) => reduceAssessmentChat(state, action)),
}));
