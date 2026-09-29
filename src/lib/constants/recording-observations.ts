import { MediaResolution } from "@google/genai";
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

// Telemetry already supplies the text on screen (prompts, tool names, paths).
/** How finely Gemini tokenizes each sampled frame. */
export const RECORDING_OBSERVATION_MEDIA_RESOLUTION =
  MediaResolution.MEDIA_RESOLUTION_LOW;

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
