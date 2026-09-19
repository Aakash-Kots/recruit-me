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
};
