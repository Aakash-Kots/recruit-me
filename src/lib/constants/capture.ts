import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { RECORDING_OBSERVATION_PROMPT_VERSION } from "@/lib/constants/recording-observations";
import {
  CaptureAnnotationKind,
  CodeChangeOrigin,
  CodeChangeStatus,
  VerificationCategory,
} from "@/lib/enums/capture";
import {
  CaptureEvidenceKeyKind,
  CaptureNotWatchedReason,
  CaptureQueryUnavailableReason,
  CaptureSearchField,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import type { CaptureModelAnnotationKind } from "@/lib/types/capture";
import type { CaptureRenderInclude } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Matches the old ingest gate, so a hook still in flight at submit is kept.
/** How long after a capture scope ends its streams still accept events. */
export const CAPTURE_LATE_GRACE_MS = 15 * 60 * 1000;

// A proposal, refusal or failure never reached the file.
/** The code change statuses whose lines landed in the working tree. */
export const CAPTURE_LANDED_CODE_CHANGE_STATUSES: ReadonlySet<CodeChangeStatus> =
  new Set([CodeChangeStatus.Applied, CodeChangeStatus.Modified]);

/** The code change origins the agent wrote, through its edit tools or its shell. */
export const CAPTURE_AGENT_CODE_CHANGE_ORIGINS: ReadonlySet<CodeChangeOrigin> =
  new Set([CodeChangeOrigin.AgentTool, CodeChangeOrigin.AgentShell]);

/** The longest prompt text a capture body or extension event keeps, after redaction. */
export const CAPTURE_PROMPT_TEXT_MAX_CHARS = 32_000;

/** The id prefix of each prompt row in the prompt timeline, followed by its turn's capture key. */
export const CAPTURE_PROMPT_ANCHOR_PREFIX = "prompt-";

/** The longest string any capture payload stores inline, after redaction. */
export const CAPTURE_PAYLOAD_STRING_MAX_CHARS = 2_000;

// Matches the prompt cap, so a closing reply keeps as much as the prompt that asked for it.
/** The longest assistant message a capture payload stores, after redaction. */
export const CAPTURE_MESSAGE_TEXT_MAX_CHARS = 32_000;

// Fixed so a stream's id is the same in every process that derives it.
/** The uuidv5 namespace that turns a scope, source and source key into a stable stream id. */
export const CAPTURE_STREAM_NAMESPACE = "4c545dde-8f48-4280-8ca5-1e8ca5d33258";

// Distinct from the stream namespace, so an event id can never equal a stream id.
/** The uuidv5 namespace that turns a stream and seq into a stable event id. */
export const CAPTURE_EVENT_NAMESPACE = "0e25a00a-7805-4586-adbb-462244cdb42e";

/** The payload shape version every agent hook capture event is written with. */
export const CAPTURE_HOOK_PAYLOAD_VERSION = 3;

/** The payload shape version every snapshot window capture event is written with. */
export const CAPTURE_SNAPSHOT_PAYLOAD_VERSION = 4;

/** The payload shape version every transcript capture event is written with. */
export const CAPTURE_TRANSCRIPT_PAYLOAD_VERSION = 1;

// Claude Code writes its own placeholder replies, such as a failed request's
// error text, under this model name; no model wrote them.
/** The model name on a transcript reply Claude Code wrote itself. */
export const CAPTURE_TRANSCRIPT_SYNTHETIC_MODEL = "<synthetic>";

/** The payload shape version every editor extension capture event is written with. */
export const CAPTURE_EXTENSION_PAYLOAD_VERSION = 1;

// Explicit sets, not a `>=`: V9 adds to V7 and V10 to V8, so no version line holds.
/** The disclosure versions that disclose the Claude Code transcript. */
export const CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS: readonly AssessmentDisclosureVersion[] =
  [AssessmentDisclosureVersion.V9, AssessmentDisclosureVersion.V10];

/** The disclosure versions that disclose the editor extension's events. */
export const CAPTURE_EXTENSION_DISCLOSURE_VERSIONS: readonly AssessmentDisclosureVersion[] =
  [AssessmentDisclosureVersion.V9, AssessmentDisclosureVersion.V10];

/** The disclosure versions that disclose a snapshot around each agent shell command. */
export const CAPTURE_SHELL_DIFF_DISCLOSURE_VERSIONS: readonly AssessmentDisclosureVersion[] =
  [AssessmentDisclosureVersion.V9, AssessmentDisclosureVersion.V10];

/** What a hook capture event's seq ends with when the route refused the hook. */
export const CAPTURE_BLOCKED_SEQ_SUFFIX = ":blocked";

/** How many capture events the org events page shows per page. */
export const CAPTURE_EVENT_PAGE_SIZE = 100;

// An ISO instant and an event id joined by an underscore, which neither contains.
/** The shape of an events page cursor in its URL. */
export const CAPTURE_EVENT_CURSOR_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z_[0-9a-f-]{36}$/;

// Any change to a projection rule, an L1 column or an id derivation bumps this,
// and ships with a replay.
/** The version of the L1 projector every row and watermark is stamped with. */
export const CAPTURE_PROJECTOR_VERSION = 4;

// One namespace per L1 table, fixed so a row's id is the same in every run.
/** The uuidv5 namespace for `agent_session` ids. */
export const CAPTURE_AGENT_SESSION_NAMESPACE =
  "2f272325-55fc-48a8-b360-f67a5258f5d0";

/** The uuidv5 namespace for `agent_turn` ids. */
export const CAPTURE_AGENT_TURN_NAMESPACE =
  "3dc995c9-7b75-4232-80a0-19174db9ebb2";

/** The uuidv5 namespace for `agent_span` ids. */
export const CAPTURE_AGENT_SPAN_NAMESPACE =
  "21e5d365-2427-49cf-9337-926dedccf540";

/** The uuidv5 namespace for `code_change` ids. */
export const CAPTURE_CODE_CHANGE_NAMESPACE =
  "4c90cf18-1a89-4865-8f46-d3fc5269fdbd";

/** The uuidv5 namespace for `commit` ids. */
export const CAPTURE_COMMIT_NAMESPACE = "2b3d5cb0-fff8-40e2-a33e-001bbcc46c52";

/** The uuidv5 namespace for `media_coverage` ids. */
export const CAPTURE_MEDIA_COVERAGE_NAMESPACE =
  "719a2a35-51af-41a2-ac87-41cb123a021d";

/** The uuidv5 namespace for `human_action` ids. */
export const CAPTURE_HUMAN_ACTION_NAMESPACE =
  "0a5ee920-2750-4cc3-959b-f67032b25603";

/** The uuidv5 namespace for live `capture_annotation` ids. */
export const CAPTURE_ANNOTATION_NAMESPACE =
  "a83d6045-d505-4bb1-a66b-644e86ece5ef";

// A burst of hooks projects once; the max wait keeps a busy session from
// postponing projection until the candidate pauses.
/** How long the projector waits for a scope's events to settle before running. */
export const CAPTURE_PROJECTION_DEBOUNCE = "10s";

/** The longest a scope's projection waits under constant activity. */
export const CAPTURE_PROJECTION_MAX_WAIT = "1m";

/** How many times a failed projection run retries; the next event retries too. */
export const CAPTURE_PROJECTION_RETRIES = 3;

// Bounds a replay's fan-out so it never floods the database.
/** How many scopes project at once across the whole app; 5 is Inngest's free-plan maximum. */
export const CAPTURE_PROJECTION_GLOBAL_CONCURRENCY = 5;

/** Most rows one projection insert or update statement writes. */
export const CAPTURE_PROJECTION_WRITE_BATCH_SIZE = 500;

/** How close two identical keyless hooks on one stream must be to project as one. */
export const CAPTURE_KEYLESS_DEDUP_WINDOW_MS = 1_000;

/** The longest a permission prompt waits for the outcome it gated. */
export const CAPTURE_PERMISSION_PAIR_WINDOW_MS = 600_000;

/** How far apart an edit's permission prompt and its outcome may be on the same path. */
export const CAPTURE_PERMISSION_PATH_SKEW_MS = 5_000;

/** How much of a check's output its span keeps, from the end. */
export const CAPTURE_OUTPUT_TAIL_CHARS = 1_000;

/** The prefix Claude Code gives every MCP server's tool names. */
export const CAPTURE_MCP_TOOL_PREFIX = "mcp__";

// A deterministic cap, unlike a timeout: the same edit always diffs the same way.
/** The most edits a projected edit diff explores before its content counts as unknown. */
export const CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH = 5_000;

// Matched against a command segment's program, or a runner's script name.
/** Which check each program or script name runs. */
export const CAPTURE_VERIFICATION_PROGRAMS: Readonly<
  Record<string, VerificationCategory>
> = {
  test: VerificationCategory.Test,
  tests: VerificationCategory.Test,
  vitest: VerificationCategory.Test,
  jest: VerificationCategory.Test,
  pytest: VerificationCategory.Test,
  mocha: VerificationCategory.Test,
  // A combined check script runs the tests.
  check: VerificationCategory.Test,
  build: VerificationCategory.Build,
  lint: VerificationCategory.Lint,
  eslint: VerificationCategory.Lint,
  biome: VerificationCategory.Lint,
  vet: VerificationCategory.Lint,
  clippy: VerificationCategory.Lint,
  tsc: VerificationCategory.Typecheck,
  typecheck: VerificationCategory.Typecheck,
};

// Well under Postgres's bind parameter limit, however many bodies a scope holds.
/** Most capture body hashes one projection load asks for in one query. */
export const CAPTURE_BODY_LOAD_BATCH_SIZE = 1_000;

/** How many stale scopes one replay page lists. */
export const CAPTURE_REPLAY_PAGE_SIZE = 500;

/** How many items one labelling call sends the model. */
export const CAPTURE_ANNOTATION_BATCH_SIZE = 40;

// Short prompts ("yes", "the other one") carry their intent in what they answer.
/** How much of the previous reply a labelled prompt carries, from the end. */
export const CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS = 1_000;

/** Retries for one labelling run before it is marked failed. */
export const CAPTURE_ANNOTATION_LABEL_RETRIES = 3;

/** The `prompt_intent` prompt's version; a bump labels every record again. */
export const CAPTURE_PROMPT_INTENT_VERSION = 2;

// A run is keyed on its kind's version, so a prompt bump opens a fresh run.
/** The version each model kind's runs are stamped with. */
export const CAPTURE_ANNOTATION_VERSIONS: Readonly<
  Record<CaptureModelAnnotationKind, number>
> = {
  [CaptureAnnotationKind.PromptIntent]: CAPTURE_PROMPT_INTENT_VERSION,
  [CaptureAnnotationKind.RecordingObservation]:
    RECORDING_OBSERVATION_PROMPT_VERSION,
};

/** The model kinds every ready session record is labelled with unasked. */
export const CAPTURE_EAGER_ANNOTATION_KINDS: readonly CaptureModelAnnotationKind[] =
  [
    CaptureAnnotationKind.PromptIntent,
    CaptureAnnotationKind.RecordingObservation,
  ];

/** Most characters of a prompt, reply or plan one rendered capture row previews. */
export const CAPTURE_QUERY_PREVIEW_CHARS = 300;

/** Most rows one rendered capture window prints before it reports truncation. */
export const CAPTURE_QUERY_WINDOW_MAX_ROWS = 60;

/** The items one capture list page holds when the caller names no limit. */
export const CAPTURE_QUERY_LIST_LIMIT_DEFAULT = 20;
/** The most items one capture list page holds, whatever the caller asks. */
export const CAPTURE_QUERY_LIST_LIMIT_MAX = 50;

/** The hits one capture search returns when the caller names no limit. */
export const CAPTURE_QUERY_SEARCH_LIMIT_DEFAULT = 20;
/** The most hits one capture search returns, whatever the caller asks. */
export const CAPTURE_QUERY_SEARCH_LIMIT_MAX = 50;

/** The most evidence keys one resolve reads. */
export const CAPTURE_QUERY_MAX_KEYS = 20;

// A resolved key reads as one line, so it carries neither a patch nor check output.
/** What a resolved evidence key's line renders, and so which bodies it loads. */
export const CAPTURE_EVIDENCE_LINE_INCLUDE: CaptureRenderInclude = {
  patches: false,
  checkOutput: false,
};

/** How many characters of text a capture search hit shows around its match. */
export const CAPTURE_QUERY_SNIPPET_CHARS = 160;

// Observed windows meet at segment boundaries, so a sliver between two isn't news.
/** The shortest stretch of a capture window reported as not watched. */
export const CAPTURE_QUERY_NOT_WATCHED_MIN_MS = 30_000;

// A turn opens before the spans and changes it holds, so at one instant it comes
// first; a not-watched stretch comes before anything read inside it.
/** Where each capture window row kind sorts among rows that start at one instant. */
export const CAPTURE_WINDOW_ROW_KIND_ORDER: Readonly<
  Record<CaptureWindowRowKind, number>
> = {
  [CaptureWindowRowKind.NotWatched]: 0,
  [CaptureWindowRowKind.MediaCoverage]: 1,
  [CaptureWindowRowKind.Turn]: 2,
  [CaptureWindowRowKind.Span]: 3,
  [CaptureWindowRowKind.CodeChange]: 4,
  [CaptureWindowRowKind.HumanAction]: 5,
  [CaptureWindowRowKind.Commit]: 6,
  [CaptureWindowRowKind.ObservationStep]: 7,
  [CaptureWindowRowKind.ObservationUnhookedAgent]: 8,
  [CaptureWindowRowKind.ObservationSaidAloud]: 9,
};

/** Where each search field sorts among hits at one instant. */
export const CAPTURE_SEARCH_FIELD_ORDER: Readonly<
  Record<CaptureSearchField, number>
> = {
  [CaptureSearchField.Prompt]: 0,
  [CaptureSearchField.Plan]: 1,
  [CaptureSearchField.Reply]: 2,
  [CaptureSearchField.AgentCommand]: 3,
  [CaptureSearchField.TerminalCommand]: 4,
  [CaptureSearchField.CommitMessage]: 5,
  [CaptureSearchField.ScreenStep]: 6,
  [CaptureSearchField.ScreenAi]: 7,
  [CaptureSearchField.SaidAloud]: 8,
};

// Each says why the screen wasn't read, so a reader never takes the stretch for idle.
/** The sentence a not-watched stretch carries for each reason it has no observation. */
export const CAPTURE_QUERY_NOT_WATCHED_SENTENCES: Readonly<
  Record<CaptureNotWatchedReason, string>
> = {
  [CaptureNotWatchedReason.NoObservationRun]:
    "the recording hasn't been watched yet",
  [CaptureNotWatchedReason.WindowUnreadable]:
    "the recording here couldn't be read",
  [CaptureNotWatchedReason.WindowFailed]:
    "watching this stretch of the recording failed",
  [CaptureNotWatchedReason.NotCovered]:
    "no watched recording window covers this stretch",
};

/** How many sub-agent launches a turn is climbed through; guards a malformed launch cycle. */
export const CAPTURE_MAX_SUBAGENT_DEPTH = 8;

/** The prefix each kind of capture evidence key is spelled with. */
export const CAPTURE_EVIDENCE_KEY_PREFIXES: Readonly<
  Record<CaptureEvidenceKeyKind, string>
> = {
  [CaptureEvidenceKeyKind.Session]: "S:",
  [CaptureEvidenceKeyKind.Event]: "E:",
  [CaptureEvidenceKeyKind.Change]: "D:",
  [CaptureEvidenceKeyKind.Media]: "R:",
  [CaptureEvidenceKeyKind.Observation]: "O:",
};

// Each says what the record can't show yet, so the reader never reports an absence.
/** The sentence a capture query relays for each reason it has no answer. */
export const CAPTURE_QUERY_UNAVAILABLE_SENTENCES: Readonly<
  Record<CaptureQueryUnavailableReason, string>
> = {
  [CaptureQueryUnavailableReason.NotSubmitted]:
    "The attempt is still in progress; its session can be read once it is submitted.",
  [CaptureQueryUnavailableReason.NoCaptureScope]:
    "This attempt predates session capture, so its session record does not exist.",
  [CaptureQueryUnavailableReason.RecordNotReady]:
    "The session record is still being built; it is usually ready about 15 minutes after submission.",
  [CaptureQueryUnavailableReason.NoIntentLabels]:
    "The prompts have not been labelled by intent yet, so they can't be filtered by it.",
};

/** What each verify command category reads as. */
export const VERIFICATION_CATEGORY_LABELS: Record<
  VerificationCategory,
  string
> = {
  [VerificationCategory.Test]: "Tests",
  [VerificationCategory.Build]: "Build",
  [VerificationCategory.Lint]: "Lint",
  [VerificationCategory.Typecheck]: "Typecheck",
};
