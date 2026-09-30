import type {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import type {
  CodeReviewCitedFiles,
  CodeReviewProgressView,
  CodeReviewSlotReport,
} from "@/lib/schemas";
import type {
  EvalJudgement,
  SettledEvalEligibility,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Slots */
// /////////////////////////////////////////////

// Keyed on slot index, not run id, so each slot's unix user owns a stable tree.
/** Every directory and file of one review slot inside a review VM. */
export type CodeReviewSlotPaths = {
  root: string;
  repo: string;
  out: string;
  xdg: string;
  quarantine: string;
  jobFile: string;
  systemFile: string;
  reportFile: string;
  citedFilesFile: string;
  outcomeFile: string;
};

/** A run whose review was launched into one slot of a review VM. */
export type StartedCodeReviewSlot = {
  runId: string;
  attempt: number;
  slotIndex: number;
};

/** A slot whose runner parsed an answer; its citations may still fail verification. */
export type CompletedCodeReviewSlotResult = {
  outcome: CodeReviewSlotOutcome.Completed;
  report: CodeReviewSlotReport;
  citedFiles: CodeReviewCitedFiles;
};

/** A slot that ended without an answer to verify. */
export type EndedCodeReviewSlotResult = {
  outcome: Exclude<CodeReviewSlotOutcome, CodeReviewSlotOutcome.Completed>;
  error: string | null;
};

/** How one finished slot ended, read back from its files. */
export type CodeReviewSlotResult =
  | CompletedCodeReviewSlotResult
  | EndedCodeReviewSlotResult;

// /////////////////////////////////////////////
/* Verdicts */
// /////////////////////////////////////////////

/** What a review actually covered, stored on the run beside its judgement. */
export type CodeReviewScope = {
  baseSha: string;
  wasTruncated: boolean;
  unreviewedPaths: string[];
};

/** A slot answer to store as the run's judgement, completed or citation-failed. */
export type JudgedCodeReviewSlotVerdict = {
  kind: CodeReviewSlotVerdictKind.Judged;
  judgement: EvalJudgement;
  scope: CodeReviewScope;
};

/** A slot that found nothing to review, so the run settles without a judgement. */
export type SettledCodeReviewSlotVerdict = {
  kind: CodeReviewSlotVerdictKind.Settled;
  settle: SettledEvalEligibility;
};

/** A slot that failed, so the run fails with a stored reason. */
export type FailedCodeReviewSlotVerdict = {
  kind: CodeReviewSlotVerdictKind.Failed;
  error: string;
};

/** Which terminal writer one slot's result goes to, and with what. */
export type CodeReviewSlotVerdict =
  | JudgedCodeReviewSlotVerdict
  | SettledCodeReviewSlotVerdict
  | FailedCodeReviewSlotVerdict;

/** One slot's result and the model provenance the proxy stamped on its run. */
export type ToCodeReviewVerdictInput = {
  result: CodeReviewSlotResult;
  modelId: string;
  providerSlug: string | null;
};

/** The model and upstream provider a run's review actually used. */
export type EvalRunProvenance = {
  modelId: string;
  providerSlug: string | null;
};

// /////////////////////////////////////////////
/* Batches */
// /////////////////////////////////////////////

/** The review VM a batch launched, and the runs whose slots started in it. */
export type StartedCodeReviewBatch = {
  /** Null when no slot started, so the VM was killed at once. */
  providerSandboxId: string | null;
  slots: StartedCodeReviewSlot[];
};

/** Which of a batch's slots are still running. */
export type PolledCodeReviewBatch = {
  pendingSlotIndexes: number[];
  /** The VM was gone, so nothing is left to wait for. */
  isSandboxGone: boolean;
};

/** One started run's verdict, read back and verified, ready to store. */
export type CollectedCodeReviewVerdict = {
  runId: string;
  attempt: number;
  verdict: CodeReviewSlotVerdict;
};

/** What one stuck-review sweep reclaimed. */
export type ReconciledStuckCodeReviews = {
  failedRuns: number;
  killedSandboxes: number;
};

// /////////////////////////////////////////////
/* Review sandbox */
// /////////////////////////////////////////////

// Secrets go in `envs` only, never into `command`, which E2B and `ps` both see.
/** One command run in a review VM, as `user` (the VM's default user when unset). */
export type ReviewSandboxCommand = {
  command: string;
  cwd?: string;
  envs?: Readonly<Record<string, string>>;
  timeoutMs: number;
  user?: string;
};

/** What a foreground command printed and how it exited. */
export type ReviewSandboxCommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

/** One file written into a review VM, owned by `user`. */
export type ReviewSandboxFileWrite = {
  path: string;
  content: string;
  user: string;
};

// A non-zero exit resolves with its code so callers can classify stderr; only an
// E2B failure throws.
/** A live review VM: run commands, launch slots, move files, and kill it. */
export type ReviewSandbox = {
  providerSandboxId: string;
  run: (command: ReviewSandboxCommand) => Promise<ReviewSandboxCommandResult>;
  launch: (command: ReviewSandboxCommand) => Promise<void>;
  writeFile: (file: ReviewSandboxFileWrite) => Promise<void>;
  readFile: (path: string) => Promise<string | null>;
  kill: () => Promise<void>;
};

/** Options for a new review VM. */
export type CreateReviewSandboxInput = {
  timeoutMs: number;
};

/** An existing review VM to reconnect to, or kill. */
export type ReviewSandboxRef = {
  providerSandboxId: string;
};

// /////////////////////////////////////////////
/* Live progress */
// /////////////////////////////////////////////

/** Which run's progress stream to open, and which connection to it this is. */
export type BuildEvalRunProgressStreamRouteInput = {
  runId: string;
  /** Bumped to reopen a stream the server rotated, since the same URL would not restart it. */
  connection: number;
};

/** The run a code review's live progress feed follows. */
export type UseCodeReviewProgressFeedInput = {
  runId: string;
};

/** A code review's live progress, as the org dashboard follows it. */
export type CodeReviewProgressFeed = {
  /** Null until the stream's first view arrives. */
  progress: CodeReviewProgressView | null;
  isStalled: boolean;
  reconnect: () => void;
};
