import type {
  AgenticCaptureConsentVersion,
  AgenticCaptureProjectStatus,
} from "@/lib/enums/agentic-profile";
import type { CondensedRecord } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A setup token the candidate page embeds in the copied connect command. */
export type MintedAgenticSetupToken = {
  setupToken: string;
  /** Epoch milliseconds after which the exchange refuses it. */
  expiresAt: number;
};

// The device token appears here once and nowhere else; only its hash is stored.
/** What the CLI receives when it exchanges a setup token for a device. */
export type AgenticDeviceGrant = {
  deviceToken: string;
  deviceId: string;
  candidateEmail: string;
};

/** The device a verified device token authorizes, and the candidate it captures for. */
export type AuthenticatedAgenticDevice = {
  deviceId: string;
  candidateProfileId: string;
  consentVersion: AgenticCaptureConsentVersion;
  candidateEmail: string;
};

/** What `GET /api/agentic-profile/me` returns, for `kismet profile status`. */
export type AgenticDeviceIdentity = {
  deviceId: string;
  candidateEmail: string;
  consentVersion: AgenticCaptureConsentVersion;
};

/** One connected or revoked device, as the candidate page lists it. */
export type AgenticDeviceSummary = {
  id: string;
  hostname: string;
  platform: string;
  cliVersion: string | null;
  consentVersion: AgenticCaptureConsentVersion;
  createdAt: Date;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
};

/** One captured project, as the candidate page lists it, with its sessions rolled up. */
export type AgenticProjectSummary = {
  id: string;
  projectKey: string;
  displayName: string;
  /** Null for a repository with no remote. */
  gitRemote: string | null;
  status: AgenticCaptureProjectStatus;
  statusChangedAt: Date | null;
  /** Main transcripts and sub-agent transcripts alike. */
  sessionCount: number;
  promptCount: number;
  /** The newest event across its sessions; null when it holds none. */
  lastActivityAt: Date | null;
};

/** The connect command the candidate page shows, and when its setup token stops working. */
export type AgenticConnectCommand = {
  command: string;
  /** Epoch milliseconds after which the exchange refuses the token. */
  expiresAt: number;
};

/** Raw transcript text read from a source offset, and the machine paths that anchor its display paths. */
export type CondenseClaudeTranscriptInput = {
  /** May end mid-line; the partial line is left for the next read. */
  chunk: string;
  /** Absolute repo root on this machine; paths under it become project-relative. */
  projectRoot: string;
  /** The user's home directory; it reads as `~` in any path or text outside the project. */
  homeDir: string;
};

/** The records condensed from a chunk, and how far the caller may advance its source offset. */
export type CondensedTranscript = {
  records: CondensedRecord[];
  /** UTF-8 bytes of the complete lines consumed. */
  consumedBytes: number;
};

/** A machine path to show in a condensed record. */
export type ToAgenticDisplayPathInput = {
  path: string;
  projectRoot: string;
  homeDir: string;
};

/** A path as a condensed record shows it: relative, home-anchored, or a credential file's basename. */
export type AgenticDisplayPath = {
  path: string;
  sensitive: boolean;
};

/** What announcing a project returns: its status now, which is how a device learns of a decision made on the page. */
export type AgenticProjectAnnouncementAck = {
  status: AgenticCaptureProjectStatus;
};

/** How far into its source transcript the server holds a session; the device resumes from here. */
export type AgenticRangeAck = {
  acknowledgedOffset: number;
};

/** What one range adds to its session row: counts to sum, and the latest version, model and event times. */
export type CondensedRecordsSummary = {
  recordCount: number;
  promptCount: number;
  toolUseCount: number;
  /** Null when no record in the range names one. */
  claudeVersion: string | null;
  model: string | null;
  firstEventAt: Date | null;
  lastEventAt: Date | null;
};

/** A scripted prompt for the consent scene, split around the secret the CLI redacts. */
export type AgenticTransferPrompt = {
  before: string;
  secret: string;
  after: string;
};

/** One scripted tool call: what its record keeps, and the output that stays on the machine. */
export type AgenticTransferToolCall = {
  tool: string;
  target: string;
  output: readonly string[];
  /** A count the record keeps in place of the output, such as a file's line count; null when none. */
  keptDetail: string | null;
  /** What the machine pane says once the output has been dropped. */
  droppedLabel: string;
};

/** One loop of the consent scene: a raw Claude Code turn and the record it condenses to. */
export type AgenticTransferExample = {
  prompt: AgenticTransferPrompt;
  toolCalls: readonly AgenticTransferToolCall[];
  usage: string;
};
