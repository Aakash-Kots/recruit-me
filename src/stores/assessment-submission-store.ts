import { create } from "zustand";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSubmissionStore = {
  /** The assessment whose submission is in flight; null when none is. */
  submittingAssessmentId: string | null;
  beginSubmission: (assessmentId: string) => void;
  endSubmission: () => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// The submit footer and the live refresh sit in different subtrees. Left set on
// success: the receipt the scene refreshes to unmounts everything that reads it.
/** Which assessment is mid-submission, so live refreshes hold off until its scene has played. */
export const useAssessmentSubmissionStore = create<AssessmentSubmissionStore>(
  (set) => ({
    submittingAssessmentId: null,
    beginSubmission: (assessmentId) =>
      set({ submittingAssessmentId: assessmentId }),
    endSubmission: () => set({ submittingAssessmentId: null }),
  }),
);
