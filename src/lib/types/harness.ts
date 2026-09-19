// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A minted pair of harness tokens with the epoch-ms instants each expires at. */
export type MintedHarnessTokens = {
  pushToken: string;
  pushExpiresAt: number;
  setupToken: string;
  setupExpiresAt: number;
};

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
