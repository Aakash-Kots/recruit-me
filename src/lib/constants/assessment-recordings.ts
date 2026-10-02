import {
  AssessmentRecordingConsentVersion,
  AssessmentRecordingEndReason,
  DisplayMonitorTypeSurfaces,
  DisplaySelfBrowserSurface,
  DisplaySurface,
  DisplaySurfaceSwitching,
  RecordingGapReason,
  RecordingMarkerKind,
} from "@/lib/enums/assessment-recordings";
import type {
  AssessmentRecordingConsent,
  CurrentTabDisplayMediaRequest,
  DisplayMediaRequest,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Widest capture the recorder asks for, in pixels. */
export const ASSESSMENT_RECORDING_VIDEO_WIDTH = 1280;

/** Tallest capture the recorder asks for, in pixels. */
export const ASSESSMENT_RECORDING_VIDEO_HEIGHT = 720;

// Screen work is mostly still text, so a low frame rate keeps a 90-minute take
// near 400 MB without losing anything a reviewer needs to read.
/** Frames per second the recorder asks the capture for. */
export const ASSESSMENT_RECORDING_FRAME_RATE = 5;

// `displaySurface` only preselects the Entire screen tab of the picker; the
// candidate can still pick a window, which the pre-flight checks for after.
/** The screen capture the pre-flight asks the browser for. */
export const ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST: DisplayMediaRequest = {
  video: {
    displaySurface: DisplaySurface.Monitor,
    width: { max: ASSESSMENT_RECORDING_VIDEO_WIDTH },
    height: { max: ASSESSMENT_RECORDING_VIDEO_HEIGHT },
    frameRate: { max: ASSESSMENT_RECORDING_FRAME_RATE },
  },
  audio: false,
  monitorTypeSurfaces: DisplayMonitorTypeSurfaces.Include,
};

/** The share surfaces a work-session recording accepts. */
export const ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES: readonly DisplaySurface[] = [
  DisplaySurface.Monitor,
];

// Chromium offers the follow-up tab itself; browsers that ignore `preferCurrentTab`
// fall back to their own picker, where only the entire screen is accepted.
/** The screen capture the follow-up pre-flight asks the browser for. */
export const ASSESSMENT_FOLLOW_UP_DISPLAY_MEDIA_REQUEST: CurrentTabDisplayMediaRequest = {
  video: {
    displaySurface: DisplaySurface.Browser,
    width: { max: ASSESSMENT_RECORDING_VIDEO_WIDTH },
    height: { max: ASSESSMENT_RECORDING_VIDEO_HEIGHT },
    frameRate: { max: ASSESSMENT_RECORDING_FRAME_RATE },
  },
  audio: false,
  monitorTypeSurfaces: DisplayMonitorTypeSurfaces.Include,
  preferCurrentTab: true,
  selfBrowserSurface: DisplaySelfBrowserSurface.Include,
  surfaceSwitching: DisplaySurfaceSwitching.Exclude,
};

/** The share surfaces a follow-up recording accepts: this tab, or the entire screen. */
export const ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES: readonly DisplaySurface[] = [
  DisplaySurface.Browser,
  DisplaySurface.Monitor,
];

// The camera only shows who is speaking, so it is kept small beside the screen.
/** The camera capture a recording asks the browser for, audio aside. */
export const ASSESSMENT_RECORDING_CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 360 },
  frameRate: { max: 15 },
};

// Speech sits around 0.05 RMS, so this puts ordinary talking near the middle of the meter.
/** How much the mic meter amplifies a sample window's RMS before clamping it to 1. */
export const ASSESSMENT_RECORDING_MIC_LEVEL_GAIN = 8;

/** Target video bitrate handed to MediaRecorder. */
export const ASSESSMENT_RECORDING_VIDEO_BITS_PER_SECOND = 600_000;

/** Target audio bitrate handed to MediaRecorder. */
export const ASSESSMENT_RECORDING_AUDIO_BITS_PER_SECOND = 32_000;

// Each rotation stops one MediaRecorder and starts the next, so every segment is
// a complete file that plays on its own.
/** How long one segment records before the recorder rotates, in milliseconds. */
export const ASSESSMENT_RECORDING_SEGMENT_MS = 60_000;

// Rotation is timer-driven, and Chrome can hold a hidden tab's timers for up to
// a minute, which is where a candidate working in their editor leaves this tab.
/** How far past the segment length a segment's declared span may run, in milliseconds. */
export const ASSESSMENT_RECORDING_SEGMENT_SLACK_MS = 60_000;

// Well above 60 s at the target bitrate: busy screen content overshoots it, and a
// rejected segment is a gap in the recording.
/** Largest segment accepted, in bytes. */
export const ASSESSMENT_RECORDING_SEGMENT_MAX_BYTES = 26_214_400;

/** How long after submission a recording may still upload its buffered segments, in milliseconds. */
export const ASSESSMENT_RECORDING_UPLOAD_GRACE_MS = 10 * 60 * 1_000;

/** Redis key namespace for the flag saying a work session is recording right now. */
export const WORK_SESSION_RECORDING_LIVE_PREFIX = "recording-live";

// Refreshed on each uploaded screen segment, which can land a held rotation plus
// a slow upload after the last, so the flag outlives two of them before lapsing.
/** How long a work session counts as recording after its last sign of life, in seconds. */
export const WORK_SESSION_RECORDING_LIVE_TTL_SECONDS =
  (2 * (ASSESSMENT_RECORDING_SEGMENT_MS + ASSESSMENT_RECORDING_SEGMENT_SLACK_MS)) /
  1_000;

/** How long a prompt waits on the recording flag before it is let through, in milliseconds. */
export const WORK_SESSION_RECORDING_LIVE_READ_TIMEOUT_MS = 250;

/** The bucket folder every recording segment is stored under, one subfolder per assessment. */
export const ASSESSMENT_RECORDING_STORAGE_PREFIX = "assessment-recordings";

/** How many times the finalize job retries before giving up. */
export const ASSESSMENT_RECORDING_FINALIZE_RETRIES = 4;

// Nightly: retention is measured in months, so a day's slack changes nothing.
/** When the recording retention sweep runs. */
export const ASSESSMENT_RECORDING_RETENTION_CRON = "0 3 * * *";

/** How many times the retention sweep retries a failed step before giving up. */
export const ASSESSMENT_RECORDING_RETENTION_RETRIES = 3;

// A backlog drains over successive nights rather than in one run whose step
// count and runtime grow without bound.
/** Most assessments whose expired footage one retention run deletes. */
export const ASSESSMENT_RECORDING_RETENTION_BATCH_SIZE = 100;

/** Most orphaned assessment folders one retention run deletes. */
export const ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE = 50;

// Past this, submission goes ahead and the rest upload in the background, well
// inside the grace after submission.
/** Longest Submit waits for buffered segments to upload, in milliseconds. */
export const ASSESSMENT_RECORDING_SUBMIT_FLUSH_TIMEOUT_MS = 30_000;

// Chrome runs a hidden tab's timers at most once a minute, so a shorter cadence
// would only bunch up while the candidate is in another app.
/** How often an interrupted recording re-alerts the candidate until they resume, in milliseconds. */
export const ASSESSMENT_RECORDING_ALERT_REMINDER_MS = 60_000;

/** The notes of the chime an interrupted recording plays, in hertz, in order. */
export const ASSESSMENT_RECORDING_ALERT_TONES_HZ: readonly number[] = [880, 660];

/** How long each note of the interruption chime sounds, in milliseconds. */
export const ASSESSMENT_RECORDING_ALERT_TONE_MS = 180;

/** What the candidate is told when a take ends, keyed by why it ended. */
export const ASSESSMENT_RECORDING_INTERRUPTION_TITLES: Record<
  AssessmentRecordingEndReason,
  string
> = {
  [AssessmentRecordingEndReason.ShareStopped]: "You stopped sharing your screen",
  [AssessmentRecordingEndReason.DeviceLost]: "Your microphone disconnected",
  [AssessmentRecordingEndReason.PageClosed]: "Recording paused when the page reloaded",
  [AssessmentRecordingEndReason.Completed]: "Your recording stopped",
  [AssessmentRecordingEndReason.UploadWindowClosed]: "The recording window has closed",
};

// The handoff between two rotations leaves a few hundred milliseconds uncovered,
// which is not a gap anyone should be shown.
/** Longest uncovered span that still reads as continuous, in milliseconds. */
export const ASSESSMENT_RECORDING_GAP_TOLERANCE_MS = 3_000;

/** Most takes one assessment may start per recording kind. */
export const ASSESSMENT_RECORDING_MAX_TAKES = 50;

// Ten hours of one-minute segments: far past any time limit, and a hard stop on a
// client minting upload URLs in a loop.
/** Most segments one take may upload per stream. */
export const ASSESSMENT_RECORDING_MAX_SEGMENTS_PER_STREAM = 600;

/** How long a segment's signed playback URL stays valid, in seconds. */
export const ASSESSMENT_RECORDING_SIGNED_URL_TTL_SECONDS = 900;

/** How long before its playback URLs expire the player re-signs them, in milliseconds. */
export const ASSESSMENT_RECORDING_SIGNED_URL_REFRESH_MARGIN_MS = 60_000;

/** First delay before retrying a failed segment upload, in milliseconds. */
export const ASSESSMENT_RECORDING_UPLOAD_RETRY_BASE_MS = 2_000;

/** Longest delay between segment upload retries, in milliseconds. */
export const ASSESSMENT_RECORDING_UPLOAD_RETRY_MAX_MS = 60_000;

// Past this the segment stays in IndexedDB, where the next page load retries it.
/** Most attempts one segment upload makes before the queue moves on. */
export const ASSESSMENT_RECORDING_UPLOAD_MAX_ATTEMPTS = 8;

// WebM with Opus is what Chromium and Firefox record natively; Safari only
// records MP4, so it falls through to the last two.
/** Recording mime types in preference order, the first one the browser supports wins. */
export const ASSESSMENT_RECORDING_MIME_CANDIDATES: readonly string[] = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
];

// The storage key's extension comes from this map, never from the client, so a
// crafted mime type cannot steer where bytes land.
/** Container types the server accepts, keyed by base mime type, and each one's file extension. */
export const ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS: Record<string, string> =
  {
    "video/webm": "webm",
    "video/mp4": "mp4",
  };

/** Prefix of every IndexedDB key the recorder buffers a segment under. */
export const ASSESSMENT_RECORDING_IDB_KEY_PREFIX = "assessment-recording";

// Codes a retry cannot fix: the window has closed, the take is not the
// candidate's, or the segment itself was refused.
/** Action error codes that drop a buffered segment instead of retrying it. */
export const ASSESSMENT_RECORDING_PERMANENT_UPLOAD_FAILURE_CODES: ReadonlySet<string> =
  new Set([
    "UNAUTHORIZED",
    "VALIDATION_ERROR",
    "ASSESSMENT_RECORDING_NOT_FOUND",
    "ASSESSMENT_RECORDING_WINDOW_CLOSED",
    "ASSESSMENT_RECORDING_SEGMENT_REJECTED",
  ]);

// The version a candidate agreed to is stamped on their assessment. A change of
// wording is a new entry here, never an edit to an existing one.
/** Every version of the recording consent, oldest first. */
export const ASSESSMENT_RECORDING_CONSENTS: readonly AssessmentRecordingConsent[] = [
  {
    version: AssessmentRecordingConsentVersion.V1,
    points: [
      "your entire screen and your microphone are recorded from the moment you press Start until your work is collected",
      "anything on that screen is captured, including notifications, messages and other applications, so close what you would not want seen",
      "the recording is seen by the hiring team in the company's workspace, alongside the rest of your assessment",
    ],
  },
  {
    version: AssessmentRecordingConsentVersion.V2,
    points: [
      "your entire screen and your microphone are recorded from the moment you press Start until your work is collected",
      "anything on that screen is captured, including notifications, messages and other applications, so close what you would not want seen",
      "the recording is seen by the hiring team in the company's workspace, alongside the rest of your assessment",
      "the recording, including its audio, is analysed by an AI model provided by Google (Gemini) to describe how you worked, and the result is shown to the hiring team",
      "the files sent for analysis are deleted as soon as the analysis finishes; the written analysis is kept with your assessment",
    ],
  },
];

/** The recording consent a candidate accepting today agrees to. */
export const ASSESSMENT_RECORDING_CONSENT_VERSION =
  AssessmentRecordingConsentVersion.V2;

/** What a reviewer is told once a recording's footage is gone; its text analysis stays. */
export const ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE =
  "The footage was deleted under the recording retention policy.";

// Worded for the hiring team, unlike the interruption titles the candidate sees.
/** What a reviewer is told about a gap in the recording, keyed by why it is there. */
export const RECORDING_GAP_REASON_LABELS: Record<RecordingGapReason, string> = {
  [RecordingGapReason.BeforeFirstTake]: "Before recording began",
  [RecordingGapReason.ShareStopped]: "Screen share stopped",
  [RecordingGapReason.DeviceLost]: "Microphone disconnected",
  [RecordingGapReason.PageClosed]: "Page reloaded",
  [RecordingGapReason.NotUploaded]: "Upload missing",
  [RecordingGapReason.StillUploading]: "Still uploading",
};

/** Display copy for each kind of marker on the recording timeline. */
export const RECORDING_MARKER_KIND_LABELS: Record<RecordingMarkerKind, string> = {
  [RecordingMarkerKind.Commit]: "Commit",
  [RecordingMarkerKind.Prompt]: "Prompt",
  [RecordingMarkerKind.Question]: "Question",
};

/** Share of the clock below which a recording with gaps reads as partial rather than gappy. */
export const ASSESSMENT_RECORDING_PARTIAL_COVERAGE_RATIO = 0.9;

// Landing exactly on the gap shows only the last frame before it; a few seconds
// earlier shows what the candidate was doing as it happened.
/** How far before a gap's start jumping to it lands, in milliseconds. */
export const ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS = 5_000;
