import type {
  AssessmentFollowUpStatus,
  FollowUpQuestionState,
} from "@/lib/enums/assessment-follow-ups";
import type {
  AssessmentDeadlineJobDecision,
  AssessmentStatus,
} from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A proposed move between two follow-up statuses. */
export type AssessmentFollowUpTransition = {
  from: AssessmentFollowUpStatus;
  to: AssessmentFollowUpStatus;
};

/** What deciding when an open follow-up closes reads. */
export type ResolveFollowUpExpiresAtInput = {
  status: AssessmentFollowUpStatus;
  dueAt: Date;
  startedAt: Date | null;
  totalSuggestedMinutes: number;
};

/** What deciding whether a woken expiry job closes the follow-up reads. */
export type ResolveFollowUpExpiryInput = ResolveFollowUpExpiresAtInput & {
  now: Date;
};

/** What a woken expiry job decided, and the moment the follow-up closes. */
export type FollowUpExpiryResolution = {
  decision: AssessmentDeadlineJobDecision;
  expiresAt: Date;
};

/** The two ends of a follow-up's window, which its reminder falls halfway between. */
export type ResolveFollowUpReminderAtInput = {
  openedAt: Date;
  dueAt: Date;
};

/** The follow-up an attempt was issued with, as the candidate is told about it before accepting. */
export type PinnedFollowUpSummary = {
  questionCount: number;
  totalSuggestedMinutes: number;
  windowHours: number;
};

/** An opened follow-up, as the candidate card and the company header read it. */
export type AssessmentFollowUpSummary = {
  status: AssessmentFollowUpStatus;
  /** The last moment the take may begin. */
  dueAt: Date;
  /** When an in-progress take is closed if it never finishes. */
  expiresAt: Date;
  consentedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  questionCount: number;
  totalSuggestedMinutes: number;
};

/** An opened follow-up and the server's clock, to find when its card next changes. */
export type ResolveFollowUpRefreshAtInput = {
  followUp: Pick<AssessmentFollowUpSummary, "status" | "expiresAt"> | null;
  now: Date;
};

/** What building a candidate assessment path needs. */
export type BuildCandidateAssessmentRouteInput = {
  assessmentId: string;
};

/** What deciding whether a candidate may enter their follow-up reads. */
export type IsFollowUpEnterableInput = {
  assessmentStatus: AssessmentStatus;
  followUp: Pick<AssessmentFollowUpSummary, "status" | "consentedAt"> | null;
};

/** A follow-up question the candidate has reached, prompt and all. */
export type ReachedFollowUpQuestion = {
  state: FollowUpQuestionState.Reached;
  id: string;
  prompt: string;
  suggestedMinutes: number;
  startedAt: Date;
  /** Null while it is the one being answered. */
  endedAt: Date | null;
};

/** A follow-up question still ahead, whose prompt stays on the server. */
export type UpcomingFollowUpQuestion = {
  state: FollowUpQuestionState.Upcoming;
  id: string;
  suggestedMinutes: number;
};

/** One follow-up question as the candidate workbench shows it. */
export type FollowUpQuestionView =
  | ReachedFollowUpQuestion
  | UpcomingFollowUpQuestion;

/** Everything the candidate follow-up workbench reads. */
export type FollowUpWorkbenchView = {
  assessmentId: string;
  workspaceName: string;
  briefTitle: string;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  followUp: AssessmentFollowUpSummary;
  questions: FollowUpQuestionView[];
  /** The question being answered; null before the take starts. */
  currentQuestionId: string | null;
  serverNow: Date;
};
