import type {
  RoleCandidateAssessmentMilestone,
  RoleCandidateSource,
  RoleCandidateStatus,
  RoleCandidateTimelineEntryKind,
} from "@/lib/enums/role-candidates";
import type { SearchTerminalEvidence, SearchTerminalRepository, SearchTerminalVerdict } from "@/lib/schemas";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// isSearchable travels with the summary because a role candidate outlives the opt-in that
// created it: someone can withdraw from search after being shortlisted, and the
// role candidate page has to say so rather than quietly showing a stale profile.
/** The person behind a role candidate, as every role candidate surface renders them. */
export type RoleCandidatePerson = {
  candidateProfileId: string;
  userId: string;
  name: string;
  image: string | null;
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
  isSearchable: boolean;
};

/** One of a candidate's role candidates in this workspace, as the search stream carries it. */
export type CandidateRoleSummary = {
  roleCandidateId: string;
  candidateProfileId: string;
  roleId: string;
  roleName: string;
  status: RoleCandidateStatus;
};

/** An assessment sent from search, with the role candidate it went to (new or existing). */
export type SearchAssessmentSent = {
  roleCandidate: CandidateRoleSummary;
  assessment: AssessmentSummary;
};

type RoleCandidateTimelineEntryBase = {
  id: string;
  occurredAt: Date;
};

/** The role candidate entering its role. */
export type RoleCandidateCreatedEntry = RoleCandidateTimelineEntryBase & {
  kind: RoleCandidateTimelineEntryKind.Created;
  /** Null once the person who added them has left the workspace. */
  actorName: string | null;
};

/** One step an assessment issued to the role candidate reached. */
export type RoleCandidateAssessmentEntry = RoleCandidateTimelineEntryBase & {
  kind: RoleCandidateTimelineEntryKind.Assessment;
  assessmentId: string;
  briefTitle: string;
  milestone: RoleCandidateAssessmentMilestone;
};

// Only the current decision is known, so it is dated by the role candidate's last update.
/** The decision the role candidate is closed with. */
export type RoleCandidateStatusChangedEntry = RoleCandidateTimelineEntryBase & {
  kind: RoleCandidateTimelineEntryKind.StatusChanged;
  status: RoleCandidateStatus;
};

/** One line of a role candidate's history. */
export type RoleCandidateTimelineEntry =
  | RoleCandidateCreatedEntry
  | RoleCandidateAssessmentEntry
  | RoleCandidateStatusChangedEntry;

/** The role candidate row as its timeline reads it. */
export type RoleCandidateTimelineRoleCandidate = {
  roleCandidateId: string;
  status: RoleCandidateStatus;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Input to lay a role candidate's history out as one list. */
export type BuildRoleCandidateTimelineInput = {
  roleCandidate: RoleCandidateTimelineRoleCandidate;
  assessments: AssessmentSummary[];
};

/** One note on a role candidate, with the author resolved for display. */
export type RoleCandidateNoteView = {
  id: string;
  body: string;
  /** Null once the author has been removed from the workspace. */
  authorUserId: string | null;
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** The role candidate itself, as its page header renders it. */
export type RoleCandidateHeaderSummary = {
  roleCandidateId: string;
  roleId: string;
  roleName: string;
  status: RoleCandidateStatus;
  source: RoleCandidateSource;
  ownerName: string | null;
  createdAt: Date;
};

// The verdicts and repositories are the ones search already computed, read back
// rather than re-derived: nothing here runs a model or a reranker.
/** Everything the role candidate page renders, from one read. */
export type RoleCandidateDetail = {
  roleCandidate: RoleCandidateHeaderSummary;
  candidate: RoleCandidatePerson;
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
  timeline: RoleCandidateTimelineEntry[];
  notes: RoleCandidateNoteView[];
};
