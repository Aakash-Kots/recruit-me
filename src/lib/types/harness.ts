import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import type {
  ClaudeHookEventName,
  CodeEditOrigin,
  CodeEditStatus,
  HarnessHookTransport,
  HarnessTokenPurpose,
} from "@/lib/enums/harness";
import type {
  AgentTranscriptEntryInput,
  SessionEventInput,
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

/** The assessment a verified push token authorizes a harness to push telemetry for. */
export type AuthenticatedHarness = {
  assessmentId: string;
  /** Which channel the token came through: a candidate-minted push token, or the committed settings file. */
  purpose: HarnessTokenPurpose.Push | HarnessTokenPurpose.Repo;
  /** True once provisioning committed capture settings into the assessment repository. */
  isCaptureCommitted: boolean;
  /** The disclosure the candidate accepted, which bounds the hook events ingest keeps. */
  disclosureVersion: AssessmentDisclosureVersion;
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
      async: true;
    };

/** One matcher group under a Claude Code settings hook event. */
export type ClaudeHookMatcherGroup = {
  matcher?: string;
  hooks: ClaudeHookHandler[];
};

/** The capture keys recruit-me writes into a Claude Code settings file. */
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
