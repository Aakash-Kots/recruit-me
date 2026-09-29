import { MediaResolution } from "@google/genai";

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
