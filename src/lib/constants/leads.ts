import { LeadSource, LeadStatus } from "@/lib/enums/leads";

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

/** Display copy for how a lead entered the pipeline. */
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  [LeadSource.Search]: "Search",
  [LeadSource.Manual]: "Manual",
};

// A lead in any of these has left the board; it is listed under Closed and
// cannot be moved until it is reopened.
/** The statuses that end a lead's run through a pipeline. */
export const LEAD_TERMINAL_STATUSES: readonly LeadStatus[] = [
  LeadStatus.Hired,
  LeadStatus.Rejected,
  LeadStatus.Withdrawn,
];

/** Longest note body accepted, in characters. */
export const LEAD_NOTE_MAX_CHARACTERS = 4000;
