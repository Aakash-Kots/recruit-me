import type {
  AssessmentActivitySignalSource,
  AssessmentActivityStreamStatus,
} from "@/lib/enums/assessment-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One announcement that an assessment's activity changed. */
export type PublishAssessmentActivitySignalInput = {
  assessmentId: string;
  source: AssessmentActivitySignalSource;
};

/** Called with the source of every signal for the assessment it listens on. */
export type AssessmentActivitySignalListener = (
  source: AssessmentActivitySignalSource,
) => void;

/** Listen for one assessment's signals until the returned function is called. */
export type SubscribeAssessmentActivityInput = {
  assessmentId: string;
  onSignal: AssessmentActivitySignalListener;
};

/** Window length and timer functions a signal coalescer runs on. */
export type SignalCoalescerInput = {
  windowMs: number;
  /** Called with every source seen since the last flush, never with an empty list. */
  onFlush: (sources: AssessmentActivitySignalSource[]) => void;
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (timer: unknown) => void;
};

/** Merges a burst of signals into at most one flush per window. */
export type SignalCoalescer = {
  push: (source: AssessmentActivitySignalSource) => void;
  /** Drops any pending trailing flush and stops the timer. */
  dispose: () => void;
};

/** A candidate's minting of access to their assessment's activity stream. */
export type MintAssessmentActivityStreamAccessInput = {
  userId: string;
  assessmentId: string;
};

/** A short-lived token and the URL it opens the activity stream at. */
export type AssessmentActivityStreamAccess = {
  token: string;
  streamUrl: string;
  /** Epoch milliseconds after which the token can no longer open a stream. */
  expiresAt: number;
};

/** What the candidate page's live refresh knows when choosing how to stay current. */
export type ResolveLiveActivityModeInput = {
  isVisible: boolean;
  /** True while a submission is in flight, so no refresh cuts its scene short. */
  isPaused: boolean;
  streamStatus: AssessmentActivityStreamStatus;
};
