import {
  LeadAssessmentMilestone,
  LeadSource,
  LeadStatus,
} from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Display copy for each lead status. */
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  [LeadStatus.Active]: "Active",
  [LeadStatus.Hired]: "Hired",
  [LeadStatus.Rejected]: "Rejected",
  [LeadStatus.Withdrawn]: "Withdrawn",
};

/** Colour of each lead status; pill-safe, since the lead page heads with it. */
export const LEAD_STATUS_TONES: Record<LeadStatus, StatePillTone> = {
  [LeadStatus.Active]: StatusTone.Green,
  [LeadStatus.Hired]: StatusTone.Purple,
  [LeadStatus.Rejected]: StatusTone.Red,
  [LeadStatus.Withdrawn]: StatusTone.Gray,
};

/** Display copy for how a lead entered the role. */
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  [LeadSource.Search]: "Search",
  [LeadSource.Manual]: "Manual",
  [LeadSource.Copilot]: "Copilot",
};

/** The decisions that end a lead's run through a role. */
export const LEAD_TERMINAL_STATUSES: readonly LeadStatus[] = [
  LeadStatus.Hired,
  LeadStatus.Rejected,
  LeadStatus.Withdrawn,
];

/** Past-tense copy for each assessment step a lead's timeline marks. */
export const LEAD_ASSESSMENT_MILESTONE_LABELS: Record<
  LeadAssessmentMilestone,
  string
> = {
  [LeadAssessmentMilestone.Sent]: "sent",
  [LeadAssessmentMilestone.Started]: "started",
  [LeadAssessmentMilestone.Submitted]: "submitted",
  [LeadAssessmentMilestone.Completed]: "completed",
};

/** Longest note body accepted, in characters. */
export const LEAD_NOTE_MAX_CHARACTERS = 4000;
