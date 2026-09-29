import {
  DecisionPointSource,
  ObservedActivity,
  ObservedDecisionOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// About five minutes per call keeps a Flash model's context small, and stays
// under Gemini's cap of ten videos per request.
/** Consecutive screen segments sent together in one observation call. */
export const RECORDING_OBSERVATION_WINDOW_SEGMENTS = 5;

/** Gemini accepts at most this many videos in one request. */
export const GEMINI_MAX_VIDEOS_PER_REQUEST = 10;

// The source is 5 fps; behaviour, not text, is what the model is asked about.
/** Frames per second Gemini samples from each clip. */
export const RECORDING_OBSERVATION_FPS = 1;

/** How long an uploaded clip may take to become usable. */
export const RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS = 120_000;

/** How often an uploaded clip's processing state is checked. */
export const RECORDING_OBSERVATION_FILE_POLL_INTERVAL_MS = 2_000;

/** Wall time one observation call may take. */
export const RECORDING_OBSERVATION_TIMEOUT_MS = 180_000;

// About two hours of five-minute windows.
/** Most windows one run observes; past it, windows with decision points are kept first. */
export const RECORDING_OBSERVATION_MAX_WINDOWS = 24;

// A turn's end bounds the pairing first; this only stops a prompt left open
// across a long silence from pairing with an unrelated later call.
/** Longest a permission prompt may wait for the tool call that answers it. */
export const RECORDING_OBSERVATION_PERMISSION_PAIRING_MS = 600_000;

// PreToolUse and PermissionRequest hooks land a moment apart, in either order.
/** How far apart an edit prompt and its ledger proposal may land and still be matched. */
export const RECORDING_OBSERVATION_LEDGER_MATCH_MS = 5_000;

/** Longest prompt text a window's context shows. */
export const RECORDING_OBSERVATION_PROMPT_CHARS = 300;

/** Longest terminal command a window's context shows. */
export const RECORDING_OBSERVATION_COMMAND_CHARS = 200;

/** How much of the brief's body each window's context shows. */
export const RECORDING_OBSERVATION_BRIEF_CHARS = 1_500;

/** Longest context block one window sends; the oldest telemetry lines go first. */
export const RECORDING_OBSERVATION_CONTEXT_CHARS = 12_000;

/** Most edited paths a post-turn review decision names. */
export const RECORDING_OBSERVATION_POST_TURN_PATHS = 3;

// Heartbeats, panel toggles and the like say nothing the footage doesn't show better.
/** The session event kinds a window's context and decision points read. */
export const RECORDING_OBSERVATION_CONTEXT_EVENT_KINDS = [
  AssessmentSessionEventKind.PromptSubmitted,
  AssessmentSessionEventKind.AgentPermissionRequested,
  AssessmentSessionEventKind.AgentPermissionDenied,
  AssessmentSessionEventKind.AgentToolUsed,
  AssessmentSessionEventKind.AgentTurnCompleted,
  AssessmentSessionEventKind.AgentTurnInterrupted,
  AssessmentSessionEventKind.DiffFileViewed,
  AssessmentSessionEventKind.FileOpened,
  AssessmentSessionEventKind.TerminalCommandExecuted,
  AssessmentSessionEventKind.IdleStarted,
  AssessmentSessionEventKind.IdleEnded,
] as const;

// Bump on any change to the observation prompt, its definitions or its schema.
/** The version of the window observation prompt and answer shape. */
export const RECORDING_OBSERVATION_PROMPT_VERSION = 1;

// A re-ask resends the whole window's video, so it is allowed once.
/** Video calls one window may make: the first, plus one re-ask naming the schema error. */
export const RECORDING_OBSERVATION_ATTEMPTS = 2;

/** Most steps one window's observation keeps. */
export const RECORDING_OBSERVATION_MAX_STEPS = 12;

/** Most agent moments outside the decision points one window keeps. */
export const RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS = 5;

/** Most things said aloud one window keeps. */
export const RECORDING_OBSERVATION_MAX_SAID_ALOUD = 3;

/** Most notable moments one window keeps. */
export const RECORDING_OBSERVATION_MAX_NOTABLE = 3;

/** Longest description, on-screen summary or note one observation item keeps. */
export const RECORDING_OBSERVATION_NOTE_CHARS = 140;

/** Longest tool name an unhooked agent moment keeps. */
export const RECORDING_OBSERVATION_TOOL_CHARS = 40;

// Starting guesses, tuned by `bun run eval:recording` against labelled fixtures.
/** An approval faster than this, with nothing read, counts as a rubber stamp. */
export const RECORDING_OBSERVATION_RUBBER_STAMP_MS = 3_000;

/** Fewer observed approvals than this and the rubber-stamp rate is not reported. */
export const RECORDING_OBSERVATION_MIN_DECISIONS = 5;

/** How soon after an agent change an edit by hand counts as fixing it. */
export const RECORDING_OBSERVATION_MANUAL_FIX_MS = 120_000;

/** Most phases a recording's timeline has. */
export const RECORDING_TIMELINE_MAX_PHASES = 12;

/** Longest phase title. */
export const RECORDING_TIMELINE_TITLE_CHARS = 60;

/** Longest phase summary. */
export const RECORDING_TIMELINE_SUMMARY_CHARS = 240;

// About 12 steps × 24 windows; past it, runs of one activity are merged first.
/** Longest step listing the timeline call reads. */
export const RECORDING_TIMELINE_INPUT_CHARS = 40_000;

/** How far phase bounds may miss their steps, or overlap each other, and still verify. */
export const RECORDING_TIMELINE_TOLERANCE_MS = 5_000;

/** Timeline calls per rollup: the first, plus one retry naming what failed verification. */
export const RECORDING_TIMELINE_ATTEMPTS = 2;

/** Display label for each observed activity, which also titles fallback phases. */
export const OBSERVED_ACTIVITY_LABELS: Record<ObservedActivity, string> = {
  [ObservedActivity.ReadingBrief]: "Reading the brief",
  [ObservedActivity.ExploringCode]: "Exploring the code",
  [ObservedActivity.ResearchingWeb]: "Researching on the web",
  [ObservedActivity.ReadingDocs]: "Reading docs",
  [ObservedActivity.PromptingAgent]: "Prompting the agent",
  [ObservedActivity.ReviewingAgentOutput]: "Reviewing agent output",
  [ObservedActivity.EditingCode]: "Editing code",
  [ObservedActivity.RunningApp]: "Running the app",
  [ObservedActivity.RunningTests]: "Running tests",
  [ObservedActivity.Debugging]: "Debugging",
  [ObservedActivity.Git]: "Working with git",
  [ObservedActivity.Idle]: "Idle",
  [ObservedActivity.OffTask]: "Off task",
  [ObservedActivity.Other]: "Other",
};

// Rendered into the observation prompt, so the definitions and the schema's enum can't drift.
/** What each review depth means, as the model is told it. */
export const REVIEW_DEPTH_DEFINITIONS: Record<ReviewDepth, string> = {
  [ReviewDepth.None]:
    "the proposal or diff was never on screen, or it was on screen with no reading: the approval came while looking elsewhere, or within a moment of it appearing",
  [ReviewDepth.Glance]:
    "it was visible briefly, with no scrolling and no focus on the changed lines",
  [ReviewDepth.Read]:
    "they visibly read it: scrolled through it, put the cursor or a selection on it, opened the diff, or lingered on the changed lines",
  [ReviewDepth.Verified]:
    "they read it and checked it: ran the tests or the app, opened the file, or searched the code",
};

/** Where calibration reads its hand-labelled fixture files; gitignored. */
export const RECORDING_CALIBRATION_FIXTURES_DIR = ".context/recording-fixtures";

// Labels are written by hand against a clock, so a decision is matched loosely.
/** How far a labelled decision's time may sit from an observed one's and still match. */
export const RECORDING_CALIBRATION_DECISION_MATCH_MS = 10_000;

/** The session length calibration normalises cost to. */
export const RECORDING_CALIBRATION_REFERENCE_SESSION_MS = 90 * 60_000;

/** Exact review-depth agreement calibration must reach before the judge ships. */
export const RECORDING_CALIBRATION_DEPTH_TARGET = 0.8;

// The rubber-stamp call is the one that matters, so it carries the higher bar.
/** `none` vs `read|verified` agreement calibration must reach before the judge ships. */
export const RECORDING_CALIBRATION_RUBBER_STAMP_TARGET = 0.95;

/** Review depths that count as having looked at the change, the opposite of a rubber stamp. */
export const READ_REVIEW_DEPTHS: ReadonlySet<ReviewDepth> = new Set([
  ReviewDepth.Read,
  ReviewDepth.Verified,
]);

// Below this share the footage misses too much of the session to judge how the
// candidate worked, rather than just the parts that happened to be recorded.
/** The least recording coverage the observed-workflow eval judges. */
export const RECORDING_OBSERVATION_MIN_COVERAGE = 0.3;

// Finalize runs ten minutes after submission; the rest is margin for a slow queue.
/** How long the eval waits for the recording to be finalized before reading the stamp again. */
export const RECORDING_OBSERVATION_FINALIZE_WAIT = "30m";

// Each run holds long video calls open, and Gemini's rate limits are per key.
/** Observed-workflow runs in flight at once across every organization. */
export const RECORDING_OBSERVATION_GLOBAL_CONCURRENCY = 2;

/** Longest decisions and observations block the observed-workflow judge reads; steps go first. */
export const RECORDING_OBSERVATION_JUDGE_INPUT_CHARS = 60_000;

/** How long a window waits before retrying after Gemini reports its quota spent. */
export const RECORDING_OBSERVATION_QUOTA_RETRY_MS = 120_000;

/** Display label for each review depth. */
export const REVIEW_DEPTH_LABELS: Record<ReviewDepth, string> = {
  [ReviewDepth.None]: "Not reviewed",
  [ReviewDepth.Glance]: "Glanced",
  [ReviewDepth.Read]: "Read",
  [ReviewDepth.Verified]: "Verified",
};

/** Display label for how an observed decision ended. */
export const OBSERVED_DECISION_OUTCOME_LABELS: Record<ObservedDecisionOutcome, string> = {
  [ObservedDecisionOutcome.Approved]: "Approved",
  [ObservedDecisionOutcome.Rejected]: "Rejected",
  [ObservedDecisionOutcome.Steered]: "Steered",
  [ObservedDecisionOutcome.Interrupted]: "Interrupted",
  [ObservedDecisionOutcome.Unclear]: "Unclear",
};

/** Display label for what asked the candidate for a decision. */
export const DECISION_POINT_SOURCE_LABELS: Record<DecisionPointSource, string> = {
  [DecisionPointSource.Edit]: "Edit",
  [DecisionPointSource.Permission]: "Permission",
  [DecisionPointSource.PostTurnReview]: "Post-turn review",
};
