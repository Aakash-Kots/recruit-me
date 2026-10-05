import { ObservedActivity } from "@/lib/enums/recording-observations";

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

/** How much of the brief's body each window's context shows. */
export const RECORDING_OBSERVATION_BRIEF_CHARS = 1_500;

/** Longest context block one window sends; the latest capture rows go first. */
export const RECORDING_OBSERVATION_CONTEXT_CHARS = 12_000;

// Bump on any change to the observation prompt, its definitions or its schema.
/** The version of the window observation prompt and answer shape. */
export const RECORDING_OBSERVATION_PROMPT_VERSION = 2;

// A re-ask resends the whole window's video, so it is allowed once.
/** Video calls one window may make: the first, plus one re-ask naming the schema error. */
export const RECORDING_OBSERVATION_ATTEMPTS = 2;

/** Most steps one window's observation keeps. */
export const RECORDING_OBSERVATION_MAX_STEPS = 12;

/** Most AI moments the context doesn't show one window keeps. */
export const RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS = 5;

/** Most things said aloud one window keeps. */
export const RECORDING_OBSERVATION_MAX_SAID_ALOUD = 3;

/** Longest description or quote one observation item keeps. */
export const RECORDING_OBSERVATION_NOTE_CHARS = 140;

/** Longest tool name an unhooked agent moment keeps. */
export const RECORDING_OBSERVATION_TOOL_CHARS = 40;

/** Display label for each observed activity. */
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

// Labels are written by hand against a clock, so a moment is matched loosely.
/** How far a labelled moment's time may sit from an observed one's and still match. */
export const RECORDING_CALIBRATION_MATCH_MS = 30_000;

/** Where calibration reads its hand-labelled fixture files; gitignored. */
export const RECORDING_CALIBRATION_FIXTURES_DIR = ".context/recording-fixtures";

/** The session length calibration normalises cost to. */
export const RECORDING_CALIBRATION_REFERENCE_SESSION_MS = 90 * 60_000;

/** Pooled active-vs-idle agreement observations must reach before Approach reads them. */
export const RECORDING_CALIBRATION_ACTIVE_TARGET = 0.9;

/** Pooled per-minute activity agreement observations must reach before Approach reads them. */
export const RECORDING_CALIBRATION_ACTIVITY_TARGET = 0.7;

/** Pooled unhooked-AI recall observations must reach before Approach reads them. */
export const RECORDING_CALIBRATION_UNHOOKED_RECALL_TARGET = 0.8;

/** The most unhooked-AI false positives one fixture may show. */
export const RECORDING_CALIBRATION_MAX_UNHOOKED_FALSE_POSITIVES = 1;

// Each window is its own step with its own clip uploads; four keeps a long
// session's wall time down without tripping Gemini's per-minute quota.
/** How many windows of one record are observed at once. */
export const RECORDING_OBSERVATION_PARALLEL_WINDOWS = 4;

// Below this share the footage misses too much of the session to judge how the
// candidate worked, rather than just the parts that happened to be recorded.
/** The least recording coverage an eval judges the footage at. */
export const RECORDING_OBSERVATION_MIN_COVERAGE = 0.3;

// Finalize runs ten minutes after submission; the rest is margin for a slow queue.
/** How long the eval waits for the recording to be finalized before reading the stamp again. */
export const RECORDING_OBSERVATION_FINALIZE_WAIT = "30m";

/** How long a window waits before retrying after Gemini reports its quota spent. */
export const RECORDING_OBSERVATION_QUOTA_RETRY_MS = 120_000;
