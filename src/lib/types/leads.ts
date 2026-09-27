import type { LeadSource, LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import type { SearchTerminalEvidence, SearchTerminalRepository, SearchTerminalVerdict } from "@/lib/schemas";
import type { RoleStageSummary } from "@/lib/types/roles";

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

/** One card on the board. */
export type BoardLead = {
  leadId: string;
  candidate: LeadCandidateSummary;
  /** Most common first, from the candidate's commit activity. */
  languages: string[];
  daysInStage: number;
};

/** One row of the closed list: a lead that reached a terminal status. */
export type ClosedLead = {
  leadId: string;
  candidate: LeadCandidateSummary;
  status: LeadStatus;
  /** Null when the stage it was closed in has since been deleted. */
  stageName: string | null;
  closedAt: Date;
};

/** One of a candidate's leads in this workspace, as the search stream carries it. */
export type CandidateLeadSummary = {
  leadId: string;
  candidateProfileId: string;
  roleId: string;
  roleName: string;
  stageName: string;
  status: LeadStatus;
};

/** One transition row as the database yields it, before it becomes an entry. */
export type LeadTransitionRow = {
  id: string;
  fromStageName: string | null;
  toStageName: string | null;
  leadStatus: LeadStatus;
  movedByName: string | null;
  movedAt: Date;
};

type LeadTimelineEntryBase = {
  id: string;
  occurredAt: Date;
  /** Null once the person who did it has left the workspace. */
  actorName: string | null;
};

/** The lead entering its role for the first time. */
export type LeadCreatedEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.Created;
  stageName: string | null;
};

/** A move between two stages. */
export type LeadStageChangedEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.StageChanged;
  fromStageName: string | null;
  toStageName: string | null;
};

/** An outcome recorded without leaving the stage it happened in. */
export type LeadStatusChangedEntry = LeadTimelineEntryBase & {
  kind: LeadTimelineEntryKind.StatusChanged;
  stageName: string | null;
  status: LeadStatus;
};

/** The entries a transition row becomes, every one of them a line of text. */
export type LeadTransitionEntry =
  | LeadCreatedEntry
  | LeadStageChangedEntry
  | LeadStatusChangedEntry;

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
  currentStage: RoleStageSummary;
  ownerName: string | null;
  daysInStage: number;
  createdAt: Date;
};

// The verdicts and repositories are the ones search already computed, read back
// rather than re-derived: nothing here runs a model or a reranker.
/** Everything the lead page renders, from one read. */
export type LeadDetail = {
  lead: LeadHeaderSummary;
  candidate: LeadCandidateSummary;
  /** Every stage of the lead's role, so the move menu can be built. */
  stages: RoleStageSummary[];
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
  timeline: LeadTransitionEntry[];
  notes: LeadNoteView[];
};
