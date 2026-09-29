// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Short-lived because it only has to survive the candidate pasting the copied
// command into a terminal.
/** How long a minted agentic-profile setup token stays valid. */
export const AGENTIC_SETUP_TOKEN_TTL_MS = 10 * 60 * 1000;

// Distinct from the `v1.` HMAC tokens and greppable in a leaked log.
/** The prefix every agentic-profile device token starts with. */
export const AGENTIC_DEVICE_TOKEN_PREFIX = "rmp_";

/** How many random bytes follow the prefix in a device token. */
export const AGENTIC_DEVICE_TOKEN_BYTES = 32;

// A hook fires on every Stop, so writing the timestamp on each request would
// cost a write per turn for a list that only needs minute-level freshness.
/** How stale a device's `last_seen_at` may get before an authenticated request refreshes it. */
export const AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

// The same budget as a harness assessment; a backfill paces itself under it.
/** Authenticated agentic-capture requests accepted per device per minute. */
export const AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE = 600;

/** Setup-token exchanges accepted per client address per minute. */
export const AGENTIC_SETUP_EXCHANGE_RATE_LIMIT_PER_MINUTE = 10;

/** The longest hostname a device may report; it is display-only. */
export const AGENTIC_DEVICE_HOSTNAME_MAX_LENGTH = 255;

/** The longest platform name a device may report, such as `darwin`. */
export const AGENTIC_DEVICE_PLATFORM_MAX_LENGTH = 32;

/** The longest CLI version string a device may report. */
export const AGENTIC_CLI_VERSION_MAX_LENGTH = 64;

/** The header the CLI reports its own version in on every authenticated request. */
export const AGENTIC_CLI_VERSION_HEADER = "X-Recruit-Me-Cli-Version";
