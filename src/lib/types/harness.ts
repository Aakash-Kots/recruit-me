import type { StructuredPatchHunk } from "diff";
import type {
  AssessmentDisclosureVersion,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { GitTreeFileMode } from "@/lib/enums/github";
import type {
  ClaudeCompactTrigger,
  ClaudeHookEventName,
  ClaudeQueuedCommandMode,
  ClaudeTranscriptAttachmentType,
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptSystemSubtype,
  CodeEditOrigin,
  CodeEditStatus,
  HarnessHookTransport,
  HarnessTokenPurpose,
  WorktreeBindingKind,
} from "@/lib/enums/harness";
import type {
  AgentTranscriptEntryInput,
  SessionEventInput,
  SnapshotManifestFile,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A hook carries no turn timing of its own, so a Stop's duration and tool count
// are recovered from the stored prompt row and passed into the mapper.
/** The turn timing the ingest service reconstructs and hands the mapper for a Stop hook. */
export type HarnessStopMetrics = {
  durationMs: number;
  toolUseCount: number;
};

// Transcript ordinals are 0-based and local to this one hook; the service offsets
// them past the session's current max before the rows land.
/** What one Claude hook maps to: session events, unstamped transcript rows, and whether it closes the session. */
export type MappedClaudeHookEvent = {
  sessionEvents: SessionEventInput[];
  transcriptEntries: AgentTranscriptEntryInput[];
  closesSession: boolean;
};

// Null fields are ones the result did not report, and are left untouched on the
// row; a background agent reports only its id and model.
/** What a parent's `Agent` tool result says about the child session it started. */
export type SubagentSessionPatch = {
  agentId: string;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheCreationTokens: number | null;
  totalDurationMs: number | null;
};

/** A minted pair of harness tokens with the epoch-ms instants each expires at. */
export type MintedHarnessTokens = {
  pushToken: string;
  pushExpiresAt: number;
  setupToken: string;
  setupExpiresAt: number;
};

/** The push token grant a running install exchanges its setup token for. */
export type HarnessPushGrant = Pick<
  MintedHarnessTokens,
  "pushToken" | "pushExpiresAt"
>;

/** One prompt's redacted, length-capped text and whether the cap truncated it. */
export type StoredPromptText = {
  text: string;
  textTruncated: boolean;
};

/** A string to redact and the character budget it is capped to. */
export type ToCappedTextInput = {
  value: string;
  maxChars: number;
};

/** The assessment a verified push token authorizes a harness to push telemetry for. */
export type AuthenticatedHarness = {
  assessmentId: string;
  /** Which channel the token came through: a candidate-minted push token, or the committed settings file. */
  purpose: HarnessTokenPurpose.Push | HarnessTokenPurpose.Repo;
  /** True once provisioning committed capture settings into the assessment repository. */
  isCaptureCommitted: boolean;
  /** The disclosure the candidate accepted, which bounds the hook events ingest keeps. */
  disclosureVersion: AssessmentDisclosureVersion;
  /** When the candidate accepted, the floor for correcting an event's clock. */
  acceptedAt: Date | null;
  /** Whether the attempt screen records its work session, pinned at issue. */
  isScreenRecorded: boolean;
  status: AssessmentStatus;
  /** The attempt's capture scope, which raw events are appended under. */
  scopeId: string;
  scopeStartedAt: Date;
  /** When the scope stopped taking work, or null while the attempt is open. */
  scopeEndedAt: Date | null;
};

/** Input to deciding whether a Claude hook must wait on the attempt's recording. */
export type ShouldGateUnrecordedPromptInput = {
  hookEventName: ClaudeHookEventName;
  purpose: AuthenticatedHarness["purpose"];
  isScreenRecorded: boolean;
  status: AssessmentStatus;
};

/** The assessment a verified setup token lets the install one-liner connect. */
export type VerifiedHarnessSetup = {
  assessmentId: string;
  /** The disclosure the candidate accepted, which bounds the hooks the script registers. */
  disclosureVersion: AssessmentDisclosureVersion;
};

/** Everything a candidate's machine needs to start pushing: tokens and the ingest origin. */
export type HarnessConnection = {
  pushToken: string;
  pushExpiresAt: number;
  setupToken: string;
  setupExpiresAt: number;
  apiOrigin: string;
};

/** How much a candidate's harness has pushed so far, for the connect card. */
export type HarnessActivity = {
  eventCount: number;
  /** When the first harness event landed, or null before any has. */
  firstActivityAt: Date | null;
  /** The commit that added capture settings to the repository, or null when capture is not committed. */
  captureSettingsSha: string | null;
  /** The latest post-baseline commit that touched the capture configuration, if any. */
  captureConfigChange: CaptureConfigChange | null;
};

/** The latest post-baseline commit that touched the committed capture configuration. */
export type CaptureConfigChange = {
  sha: string;
  modifiedAt: Date;
};

/** The first time Claude Code reported its project or local settings changing mid-session. */
export type MidSessionSettingsChange = {
  /** The settings file relative to the session's directory, or null when outside it. */
  path: string | null;
};

/** One row of the Claude hook table both the setup script and the committed settings render from. */
export type ClaudeHookRegistration = {
  event: ClaudeHookEventName;
  timeoutSeconds: number;
  /** True for events Claude Code runs only as command hooks, whichever transport the rest use. */
  commandOnly: boolean;
  /** The first disclosure version whose copy covers this event. */
  sinceDisclosureVersion: AssessmentDisclosureVersion;
  /** Narrows which occurrences of the event fire the hook; absent means all of them. */
  matcher?: string;
};

/** One Claude Code hook handler, as written into a settings file. */
export type ClaudeHookHandler =
  | {
      type: HarnessHookTransport.Http;
      url: string;
      headers: Record<string, string>;
      timeout: number;
    }
  | {
      type: HarnessHookTransport.Command;
      command: string;
      timeout: number;
      /** Omitted when the hook must finish before Claude Code moves on. */
      async?: true;
    };

/** One matcher group under a Claude Code settings hook event. */
export type ClaudeHookMatcherGroup = {
  matcher?: string;
  hooks: ClaudeHookHandler[];
};

/** The capture keys Telos writes into a Claude Code settings file. */
export type ClaudeCaptureSettings = {
  $comment?: string;
  disableAllHooks?: boolean;
  allowedHttpHookUrls?: string[];
  hooks: Partial<Record<ClaudeHookEventName, ClaudeHookMatcherGroup[]>>;
};

// Harness-neutral, so any agent's mapper can describe an edit the same way; the
// ledger service owns the ids the row hangs off (assessment, worktree, session).
/** One agent file edit as a hook reports it, ready to insert or merge onto its ledger row. */
export type CodeEditUpsert = {
  clientEditId: string;
  origin: CodeEditOrigin;
  status: CodeEditStatus;
  toolUseId: string;
  promptId: string | null;
  toolName: string;
  /** Relative to the hook's working directory. */
  path: string;
  proposedAt: Date | null;
  resolvedAt: Date | null;
  beforeSha256: string | null;
  afterSha256: string | null;
  /** Redacted unified diff: the proposal while proposed, what landed once resolved. */
  patch: string;
  /** The agent's own proposal, kept only when the candidate modified it. */
  proposedPatch: string | null;
  patchTruncated: boolean;
  linesAdded: number;
  linesRemoved: number;
};

/** The ledger columns the merge reads off an existing row to decide what an incoming edit changes. */
export type CodeEditState = Pick<
  CodeEditUpsert,
  "status" | "proposedAt" | "patch" | "proposedPatch"
>;

/** The columns a merge writes onto an existing edit-ledger row. */
export type CodeEditChanges = Partial<CodeEditUpsert>;

/** The worktree row fields a snapshot's binding decision reads. */
export type WorktreeBindingCandidate = {
  id: string;
  slug: string;
  gitWorktreeKey: string | null;
};

/** Which worktree row a snapshot's git worktree key lands on. */
export type WorktreeBinding =
  | { kind: WorktreeBindingKind.Keyed; worktreeId: string }
  | { kind: WorktreeBindingKind.AdoptDefault }
  | { kind: WorktreeBindingKind.InsertKeyed; slug: string };

/** One file provisioning commits into an own-harness repository in a single tree. */
export type HarnessCaptureTreeEntry = {
  path: string;
  mode: GitTreeFileMode;
  content: string;
};

/** A ledger row's diff as stored: redacted, then capped at a line boundary. */
export type StoredCodeEditPatch = {
  patch: string;
  truncated: boolean;
};

// Paths are relative to the repository root, since git produced the diff; an
// agent-tool row's are relative to the hook's working directory instead.
/** One file's changes in a working-tree snapshot, secrets already scrubbed line by line. */
export type SnapshotFileDiff = {
  path: string;
  /** The name before a rename, or null when the file kept its name. */
  previousPath: string | null;
  hunks: StructuredPatchHunk[];
};

/** A snapshot manifest's changed files, and whether a cap cut any off. */
export type ParsedSnapshotManifest = {
  files: SnapshotManifestFile[];
  isTruncated: boolean;
};

/** A snapshot file diff left after the agent's own edits are taken out, counting only what is left. */
export type UnexplainedFileDiff = SnapshotFileDiff & {
  linesAdded: number;
  linesRemoved: number;
};

/** An agent-tool edit a snapshot window's diff is checked against. */
export type ExplainingCodeEdit = {
  path: string;
  patch: string;
};

/** The complete JSONL lines of a Claude Code transcript, already read off disk. */
export type ReadClaudeTranscriptLinesInput = {
  lines: readonly string[];
};

/** The token counts one assistant transcript line reports. */
export type ClaudeTranscriptUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
};

// Read defensively from a format Claude Code changes between versions, so any
// field it omits is null rather than a parse failure.
/** The fields any transcript line may carry about where and when it was written. */
export type ClaudeTranscriptLineContext = {
  version: string | null;
  timestamp: string | null;
  uuid: string | null;
  parentUuid: string | null;
  /** The prompt a user line belongs to; Claude Code writes none on assistant lines. */
  promptId: string | null;
  isSidechain: boolean;
  /** The sub-agent id on a sub-agent transcript's lines. */
  agentId: string | null;
};

/** One content block of a transcript message, reduced to what a reader can use. */
export type ClaudeTranscriptBlock =
  | { blockType: ClaudeTranscriptBlockType.Text; text: string }
  | { blockType: ClaudeTranscriptBlockType.Image }
  | { blockType: ClaudeTranscriptBlockType.Thinking; thinkingChars: number }
  | {
      blockType: ClaudeTranscriptBlockType.ToolUse;
      toolUseId: string;
      toolName: string;
    }
  | {
      blockType: ClaudeTranscriptBlockType.ToolResult;
      toolUseId: string;
      isError: boolean;
      /** UTF-8 size of the tool's output; the output itself is never kept. */
      outputBytes: number;
    };

/** A `user` line: a prompt, injected context, or the results of tool calls. */
export type ClaudeTranscriptUserEntry = ClaudeTranscriptLineContext & {
  lineType: ClaudeTranscriptLineType.User;
  /** A plain-string message arrives as a single text block. */
  blocks: ClaudeTranscriptBlock[];
  isMeta: boolean;
  isCompactSummary: boolean;
  /** False when Claude Code injected the line, such as a task notification. */
  isHumanOrigin: boolean;
  /** Whether the human interrupted the tool call this line reports. */
  isToolInterrupted: boolean;
};

// Claude Code writes one line per content block and repeats the message's id
// and usage on each, so a reader counting usage dedupes by `messageId`.
/** An `assistant` line: one or more content blocks of one model message. */
export type ClaudeTranscriptAssistantEntry = ClaudeTranscriptLineContext & {
  lineType: ClaudeTranscriptLineType.Assistant;
  blocks: ClaudeTranscriptBlock[];
  messageId: string | null;
  requestId: string | null;
  model: string | null;
  usage: ClaudeTranscriptUsage | null;
  /** Claude Code's synthetic message after a request finally failed. */
  isApiErrorMessage: boolean;
  /** The failure kind on an API error message, such as `rate_limit`. */
  errorType: string | null;
  /** The HTTP status of the request that finally failed, when one answered. */
  apiErrorStatus: number | null;
};

/** A `system` line marking that the conversation was compacted. */
export type ClaudeTranscriptCompactionEntry = ClaudeTranscriptLineContext & {
  lineType: ClaudeTranscriptLineType.System;
  subtype: ClaudeTranscriptSystemSubtype.CompactBoundary;
  trigger: ClaudeCompactTrigger | null;
  preCompactTokens: number | null;
};

/** A `system` line recording a failed API request Claude Code is retrying. */
export type ClaudeTranscriptApiErrorEntry = ClaudeTranscriptLineContext & {
  lineType: ClaudeTranscriptLineType.System;
  subtype: ClaudeTranscriptSystemSubtype.ApiError;
  httpStatus: number | null;
  /** The network error code, such as `ECONNRESET`, when no response arrived. */
  connectionCode: string | null;
  retryAttempt: number | null;
  maxRetries: number | null;
};

/** A command queued while the agent was mid-turn, such as a prompt typed ahead. */
export type ClaudeTranscriptQueuedCommandEntry = ClaudeTranscriptLineContext & {
  lineType: ClaudeTranscriptLineType.Attachment;
  attachmentType: ClaudeTranscriptAttachmentType.QueuedCommand;
  commandMode: ClaudeQueuedCommandMode | null;
  blocks: ClaudeTranscriptBlock[];
};

/** One transcript line the parser recognised, discriminated by its line type. */
export type ClaudeTranscriptEntry =
  | ClaudeTranscriptUserEntry
  | ClaudeTranscriptAssistantEntry
  | ClaudeTranscriptCompactionEntry
  | ClaudeTranscriptApiErrorEntry
  | ClaudeTranscriptQueuedCommandEntry;
