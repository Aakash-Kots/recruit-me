import type {
  AssessmentFollowUpStatus,
  FollowUpDiffLineKind,
  FollowUpEditsState,
  FollowUpQuestionState,
} from "@/lib/enums/assessment-follow-ups";
import type {
  AssessmentAnswerCardVariant,
  AssessmentDeadlineJobDecision,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { FollowUpQuestionSnapshot } from "@/lib/schemas";
import type { RecordingSpan } from "@/lib/types/assessment-recordings";
import type { AssessmentSectionPill } from "@/lib/types/assessments";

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

/** What deciding when a follow-up's take ends reads. */
export type ResolveFollowUpClosedAtInput = {
  dueAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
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

/** A follow-up question the candidate reached, as a company reviewer replays it. */
export type ReachedFollowUpChapter = {
  state: FollowUpQuestionState.Reached;
  questionId: string;
  /** One-based, in the order the questions are asked. */
  position: number;
  prompt: string;
  suggestedMinutes: number;
  startedAt: Date;
  endedAt: Date;
  durationMs: number;
};

/** A follow-up question the candidate never reached, prompt and all. */
export type UpcomingFollowUpChapter = {
  state: FollowUpQuestionState.Upcoming;
  questionId: string;
  position: number;
  prompt: string;
  suggestedMinutes: number;
};

/** One follow-up question as the company's replay chapters it. */
export type FollowUpChapter = ReachedFollowUpChapter | UpcomingFollowUpChapter;

/** A stored answer marker, as building chapters reads it. */
export type FollowUpAnswerMarker = {
  questionId: string;
  startedAt: Date;
  endedAt: Date | null;
};

/** What building a follow-up's chapters reads. */
export type BuildFollowUpChaptersInput = {
  questions: FollowUpQuestionSnapshot;
  markers: readonly FollowUpAnswerMarker[];
  /** Where a marker left open ends: when the take finished, expired, or now. */
  closedAt: Date;
};

/** One line of a follow-up edit diff, without its leading marker. */
export type FollowUpDiffLine = {
  kind: FollowUpDiffLineKind;
  text: string;
};

/** One hunk of a follow-up edit diff. */
export type FollowUpDiffHunk = {
  oldStart: number;
  newStart: number;
  lines: FollowUpDiffLine[];
};

/** One file a follow-up edited. */
export type FollowUpDiffFile = {
  path: string;
  /** The path before a rename; null when the file kept its name. */
  previousPath: string | null;
  additions: number;
  deletions: number;
  isBinary: boolean;
  hunks: FollowUpDiffHunk[];
};

/** A follow-up's edits, cut to a line budget. */
export type FollowUpDiff = {
  files: FollowUpDiffFile[];
  /** Diff lines left out past the budget or in a file that could not be read. */
  hiddenLineCount: number;
};

/** What parsing a follow-up's stored patch reads. */
export type ParseFollowUpPatchInput = {
  /** `git diff -p -M` output, possibly cut mid-file at the capture's byte cap. */
  patch: string;
  maxRenderedLines: number;
};

/** A follow-up's edits, saved and parsed. */
export type CapturedFollowUpEdits = FollowUpDiff & {
  state: FollowUpEditsState.Captured;
};

/** A follow-up's edits, not saved yet or never saved. */
export type UnsavedFollowUpEdits = {
  state: FollowUpEditsState.Pending | FollowUpEditsState.Missing;
};

/** A follow-up's edits as the company sheet shows them. */
export type FollowUpEditsView = CapturedFollowUpEdits | UnsavedFollowUpEdits;

/** What a company reviewer reads beside a follow-up's replay. */
export type FollowUpReview = {
  chapters: FollowUpChapter[];
  edits: FollowUpEditsView;
};

/** The follow-up card's answer: a waiting line, or the take it can report on. */
export type FollowUpReading =
  | {
      variant: AssessmentAnswerCardVariant.Pending;
      pill: AssessmentSectionPill;
      note: string;
    }
  | {
      variant: AssessmentAnswerCardVariant.Content;
      pill: AssessmentSectionPill;
      answer: string;
      footnote: string;
      /** From when the take began to when it closed, or to now while it runs. */
      clockWindow: RecordingSpan;
      reachedChapters: ReachedFollowUpChapter[];
    };

/** What describing a follow-up for the answer card reads. */
export type DescribeFollowUpInput = {
  /** The follow-up the attempt was issued with; null when it has none. */
  pinnedFollowUp: PinnedFollowUpSummary | null;
  /** Null until submission opens the follow-up. */
  followUp: AssessmentFollowUpSummary | null;
  chapters: readonly FollowUpChapter[];
  displayTimeZone: string;
  now: Date;
};
