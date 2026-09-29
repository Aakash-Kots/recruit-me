import type {
  AgenticCaptureConsentVersion,
  AgenticCaptureProjectStatus,
} from "@/lib/enums/agentic-profile";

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

/** What `GET /api/agentic-profile/me` returns, for `recruit-me profile status`. */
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
