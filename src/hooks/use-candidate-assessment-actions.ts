"use client";

import { createContext, useContext } from "react";
import {
  acceptAssessmentInvitation,
  confirmAssessmentGithubInvite,
  declineAssessmentInvitation,
  retryAssessmentProvisioningWork,
  startTimedAssessment,
  submitAssessmentWork,
} from "@/app/dashboard/actions";
import type { CandidateAssessmentActions } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The real server actions are the default, so only the dev timed-assessment demo
// ever provides a value: its fakes move the demo to the next stage instead.
/** The actions the candidate assessment screens call. */
export const CandidateAssessmentActionsContext =
  createContext<CandidateAssessmentActions>({
    acceptInvitation: acceptAssessmentInvitation,
    declineInvitation: declineAssessmentInvitation,
    retryProvisioning: retryAssessmentProvisioningWork,
    confirmGithubInvite: confirmAssessmentGithubInvite,
    startTimed: startTimedAssessment,
    submitWork: submitAssessmentWork,
  });

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** The actions the candidate assessment screens call: the server's, unless the dev demo stands in fakes. */
export function useCandidateAssessmentActions(): CandidateAssessmentActions {
  return useContext(CandidateAssessmentActionsContext);
}
