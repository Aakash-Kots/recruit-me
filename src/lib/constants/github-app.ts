import {
  GithubAccountType,
  GithubConnectOutcome,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";
import { StatusTone } from "@/lib/enums/status";
import type { AlertBannerTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Bumped whenever the install `state` payload changes shape. */
export const GITHUB_INSTALL_STATE_VERSION = 1;

// Long enough to read GitHub's permission screen and pick an account, short
// enough that a state left in a browser history is useless by the time it leaks.
/** How long a signed install `state` stays acceptable, in seconds. */
export const GITHUB_INSTALL_STATE_TTL_SECONDS = 600;

// sameSite "lax" is load-bearing: GitHub's return is a cross-site top-level GET,
// which "lax" permits and "strict" drops, taking the single-use check with it.
/** Cookie holding the nonce that makes one install `state` single-use. */
export const GITHUB_INSTALL_STATE_COOKIE = "github_install_state";

/** Where an App's public installation page lives, before the slug. */
export const GITHUB_APPS_BASE_URL = "https://github.com/apps";

/** Query parameter the settings page reads the installation outcome from. */
export const GITHUB_CONNECT_PARAM = "github";

/** Display copy for each installation status. */
export const GITHUB_INSTALLATION_STATUS_LABELS: Record<
  GithubInstallationStatus,
  string
> = {
  [GithubInstallationStatus.Active]: "Connected",
  [GithubInstallationStatus.Suspended]: "Suspended on GitHub",
  [GithubInstallationStatus.Removed]: "Uninstalled on GitHub",
};

/** Colour of each installation status; a suspension waits on the workspace to act. */
export const GITHUB_INSTALLATION_STATUS_TONES: Record<
  GithubInstallationStatus,
  StatusTone
> = {
  [GithubInstallationStatus.Active]: StatusTone.Green,
  [GithubInstallationStatus.Suspended]: StatusTone.Amber,
  [GithubInstallationStatus.Removed]: StatusTone.Red,
};

// The failure copy is deliberately generic: the route logs the typed error, and
// naming it in a URL would tell an attacker which of the checks they tripped.
/** What the settings banner says about each way the return from GitHub ended. */
export const GITHUB_CONNECT_OUTCOME_MESSAGES: Record<
  GithubConnectOutcome,
  string
> = {
  [GithubConnectOutcome.Connected]: "GitHub is connected to this workspace.",
  [GithubConnectOutcome.StateMissing]:
    "GitHub finished installing but did not say which workspace it belongs to. Click Connect again from the workspace you want it on.",
  [GithubConnectOutcome.RequestPending]:
    "An owner of that GitHub account still has to approve the installation. Connect again once they have.",
  [GithubConnectOutcome.Failed]:
    "GitHub could not be connected. Click Connect and complete the installation again.",
};

// Higher than the Inngest default because a delivery that walks commit history
// can hit a rate limit, and the wait consumes an attempt.
/** Attempts a webhook delivery is processed with before it is marked failed. */
export const GITHUB_WEBHOOK_PROCESS_RETRIES = 5;

// The per-repository key serializes one repository; this bounds the whole
// function, so a fanout across many repositories cannot exhaust the DB pool.
/** Deliveries processed at once across every repository; 5 is Inngest's free-plan maximum. */
export const GITHUB_WEBHOOK_PROCESS_CONCURRENCY_LIMIT = 5;

/** The prefix a fully qualified branch ref carries, as `push` deliveries send it. */
export const GITHUB_BRANCH_REF_PREFIX = "refs/heads/";

// A pending approval is not a failure: it waits on a GitHub owner, so it is amber.
/** Colour of the settings banner for each way the return from GitHub ended. */
export const GITHUB_CONNECT_OUTCOME_TONES: Record<
  GithubConnectOutcome,
  AlertBannerTone
> = {
  [GithubConnectOutcome.Connected]: StatusTone.Green,
  [GithubConnectOutcome.StateMissing]: StatusTone.Red,
  [GithubConnectOutcome.RequestPending]: StatusTone.Amber,
  [GithubConnectOutcome.Failed]: StatusTone.Red,
};

/** Display copy for the kind of GitHub account an installation sits on. */
export const GITHUB_ACCOUNT_TYPE_LABELS: Record<GithubAccountType, string> = {
  [GithubAccountType.User]: "User",
  [GithubAccountType.Organization]: "Organization",
};
