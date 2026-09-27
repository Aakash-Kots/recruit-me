import type {
  LeadAssessmentMilestone,
  LeadSource,
  LeadStatus,
  LeadTimelineEntryKind,
} from "@/lib/enums/leads";
import type { SearchTerminalEvidence, SearchTerminalRepository, SearchTerminalVerdict } from "@/lib/schemas";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// isSearchable travels with the summary because a lead outlives the opt-in that
// created it: someone can withdraw from search after being shortlisted, and the
// lead page has to say so rather than quietly showing a stale profile.
/** The person behind a lead, as every lead surface renders them. */
export type LeadCandidateSummary = {
  candidateProfileId: string;
  userId: string;
  name: string;
  image: string | null;
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
  isSearchable: boolean;
};

/** One of a candidate's leads in this workspace, as the search stream carries it. */
export type CandidateLeadSummary = {
  leadId: string;
  candidateProfileId: string;
  roleId: string;
  roleName: string;
  status: LeadStatus;
};

/** An assessment sent from search, with the lead it went to (new or existing). */
export type SearchAssessmentSent = {
  lead: CandidateLeadSummary;
  assessment: AssessmentSummary;
};

type LeadTimelineEntryBase = {
  id: string;
  occurredAt: Date;
};

/** The lead entering its role. */
export type LeadCreatedEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.Created;
  /** Null once the person who added them has left the workspace. */
  actorName: string | null;
};

/** One step an assessment issued to the lead reached. */
export type LeadAssessmentEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.Assessment;
  assessmentId: string;
  briefTitle: string;
  milestone: LeadAssessmentMilestone;
};

// Only the current decision is known, so it is dated by the lead's last update.
/** The decision the lead is closed with. */
export type LeadStatusChangedEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.StatusChanged;
  status: LeadStatus;
};

/** One line of a lead's history. */
export type LeadTimelineEntry =
  | LeadCreatedEntry
  | LeadAssessmentEntry
  | LeadStatusChangedEntry;

/** The lead row as its timeline reads it. */
export type LeadTimelineLead = {
  leadId: string;
  status: LeadStatus;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Input to lay a lead's history out as one list. */
export type BuildLeadTimelineInput = {
  lead: LeadTimelineLead;
  assessments: AssessmentSummary[];
};

/** One note on a lead, with the author resolved for display. */
export type LeadNoteView = {
  id: string;
  body: string;
  /** Null once the author has been removed from the workspace. */
  authorUserId: string | null;
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** The lead itself, as its page header renders it. */
export type LeadHeaderSummary = {
  leadId: string;
  roleId: string;
  roleName: string;
  status: LeadStatus;
  source: LeadSource;
  ownerName: string | null;
  createdAt: Date;
};

// The verdicts and repositories are the ones search already computed, read back
// rather than re-derived: nothing here runs a model or a reranker.
/** Everything the lead page renders, from one read. */
export type LeadDetail = {
  lead: LeadHeaderSummary;
  candidate: LeadCandidateSummary;
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
  timeline: LeadTimelineEntry[];
  notes: LeadNoteView[];
};
