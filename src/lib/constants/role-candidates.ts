import {
  RoleCandidateAssessmentMilestone,
  RoleCandidateSource,
  RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { StatusTone } from "@/lib/enums/status";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display copy for each role candidate status. */
export const ROLE_CANDIDATE_STATUS_LABELS: Record<RoleCandidateStatus, string> = {
  [RoleCandidateStatus.Active]: "Active",
  [RoleCandidateStatus.Hired]: "Hired",
  [RoleCandidateStatus.Rejected]: "Rejected",
  [RoleCandidateStatus.Withdrawn]: "Withdrawn",
};

/** Colour of each role candidate status; pill-safe, since the role candidate page heads with it. */
export const ROLE_CANDIDATE_STATUS_TONES: Record<RoleCandidateStatus, StatePillTone> = {
  [RoleCandidateStatus.Active]: StatusTone.Green,
  [RoleCandidateStatus.Hired]: StatusTone.Purple,
  [RoleCandidateStatus.Rejected]: StatusTone.Red,
  [RoleCandidateStatus.Withdrawn]: StatusTone.Gray,
};

/** Display copy for how a role candidate entered the role. */
export const ROLE_CANDIDATE_SOURCE_LABELS: Record<RoleCandidateSource, string> = {
  [RoleCandidateSource.Search]: "Search",
  [RoleCandidateSource.Manual]: "Manual",
  [RoleCandidateSource.Copilot]: "Copilot",
  [RoleCandidateSource.Invite]: "Invited by email",
};

/** The decisions that end a role candidate's run through a role. */
export const ROLE_CANDIDATE_TERMINAL_STATUSES: readonly RoleCandidateStatus[] = [
  RoleCandidateStatus.Hired,
  RoleCandidateStatus.Rejected,
  RoleCandidateStatus.Withdrawn,
];

/** Past-tense copy for each assessment step a role candidate's timeline marks. */
export const ROLE_CANDIDATE_ASSESSMENT_MILESTONE_LABELS: Record<
  RoleCandidateAssessmentMilestone,
  string
> = {
  [RoleCandidateAssessmentMilestone.Sent]: "sent",
  [RoleCandidateAssessmentMilestone.Started]: "started",
  [RoleCandidateAssessmentMilestone.Submitted]: "submitted",
  [RoleCandidateAssessmentMilestone.Completed]: "completed",
};

/** Longest note body accepted, in characters. */
export const ROLE_CANDIDATE_NOTE_MAX_CHARACTERS = 4000;
