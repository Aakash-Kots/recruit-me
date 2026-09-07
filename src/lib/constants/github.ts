import { GithubSyncStatus } from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Root of every GitHub link we compose; no table stores a URL. */
export const GITHUB_BASE_URL = "https://github.com";

// Owner logins are alphanumeric with hyphens and at most 39 characters;
// repository names also allow dots and underscores, so `foo.github.io` is legal.
/** Shape of an `owner/name` repository reference, checked before any request. */
export const GITHUB_REPOSITORY_FULL_NAME_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

/** Display copy for each ingestion status. */
export const GITHUB_SYNC_STATUS_LABELS: Record<GithubSyncStatus, string> = {
  [GithubSyncStatus.Pending]: "Queued",
  [GithubSyncStatus.Syncing]: "Syncing now",
  [GithubSyncStatus.Synced]: "Up to date",
  [GithubSyncStatus.Failed]: "Last sync failed",
};

/** Repositories highlighted on a candidate's own profile, most active first. */
export const GITHUB_PROFILE_TOP_REPOSITORY_LIMIT = 6;

/** Languages summarized on a candidate's own profile, most used first. */
export const GITHUB_PROFILE_TOP_LANGUAGE_LIMIT = 8;

/** Repositories fetched per `viewer.repositories` page. */
export const GITHUB_REPOSITORY_PAGE_SIZE = 25;

/** Commits fetched per `history` page. 100 is GitHub's hard maximum. */
export const GITHUB_COMMIT_PAGE_SIZE = 100;

// Measured against the live API: 50 repositories costs one rate-limit point but
// reliably 502s, and 10 is flaky. The wall is response size, not quota.
/** Repositories aliased into a single commit query. */
export const GITHUB_COMMIT_BATCH_SIZE = 5;

/** Languages stored per repository, largest first. */
export const GITHUB_REPOSITORY_LANGUAGE_LIMIT = 10;

// Metadata is stored for every repository so a profile never under-reports its
// repository count; only the far more expensive commit sync is capped.
/** Repositories whose commit history is synced, most recently pushed first. */
export const GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT = 100;

/** Commits stored per repository per run. */
export const GITHUB_REPOSITORY_COMMIT_LIMIT = 1_000;

// history(since:) filters on commit date, not push date, so merging a branch that
// was opened weeks ago pushes commits dated before the last sync. Re-reading a
// window of already-stored commits is cheap; missing them is not.
/** How far before the last sync `history(since:)` reaches back. */
export const GITHUB_COMMIT_SYNC_OVERLAP_DAYS = 30;

/** Repository metadata pages walked before abandoning a pathological account. */
export const GITHUB_REPOSITORY_PAGE_LIMIT = 20;

// Deliberately loose. A false exclusion discounts real work by a real person,
// while a missed import only fails to help one.
/** Additions past which a commit reads as a vendor dump rather than authorship. */
export const GITHUB_BULK_IMPORT_ADDITION_LIMIT = 25_000;

/** Changed files past which a commit reads as a bulk import. */
export const GITHUB_BULK_IMPORT_FILE_LIMIT = 500;

/** Commits in one day past which the day reads as an import, not a day's work. */
export const GITHUB_DAILY_COMMIT_LIMIT = 200;

/** Commit messages are truncated to this many characters before storage. */
export const GITHUB_COMMIT_MESSAGE_LIMIT = 2_000;

// Postgres binds at most 65,535 parameters per statement, and the caps above
// permit 100 repositories of 1,000 commits — an account-wide id list overruns it.
/** Commit ids one UPDATE may name before the statement is split. */
export const GITHUB_COMMIT_UPDATE_BATCH_SIZE = 10_000;

// Reading `rateLimit` off a response is too late for the query already spent, so
// the next query is what gets held back.
/** Rate-limit points kept in reserve before a query refuses to run. */
export const GITHUB_RATE_LIMIT_RESERVE = 50;

// GitHub omits both reset headers on some 403s, and a wait with no upper bound
// would park an Inngest attempt forever.
/** How long to wait when a rate-limited response names no reset time. */
export const GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS = 60_000;

/** Ingestion runs executing in parallel across all candidates. */
export const GITHUB_INGEST_CONCURRENCY_LIMIT = 5;

/** Ingestion runs started per minute across all candidates. */
export const GITHUB_INGEST_THROTTLE_LIMIT = 30;

// Both lanes draw from one shared GITHUB_IMPORT_TOKEN rate-limit pool, so the
// bulk lane stays well under the signup lane's share and never starves it.
/** Import ingestion runs executing in parallel across all candidates. */
export const GITHUB_IMPORT_INGEST_CONCURRENCY_LIMIT = 2;

/** Import ingestion runs started per minute across all candidates. */
export const GITHUB_IMPORT_INGEST_THROTTLE_LIMIT = 10;

// Higher than the Inngest default of 3 because a rate-limit wait consumes an
// attempt, and a primary-limit reset can be an hour out.
/** Attempts an ingestion run makes before it fails. */
export const GITHUB_INGEST_RETRIES = 5;

// Stricter than the owner half of GITHUB_REPOSITORY_FULL_NAME_PATTERN above,
// which tolerates consecutive and trailing hyphens because a repository path
// is only ever checked, never constructed from user input.
/** A GitHub login: 1-39 alphanumerics with single internal hyphens. */
export const GITHUB_LOGIN_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Shape of a profile URL a login may be pasted as, capturing the path after the host. */
export const GITHUB_PROFILE_URL_PATTERN =
  /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.*)$/i;

// First path segments github.com reserves for its own pages. Without this,
// pasting github.com/orgs/rust-lang would import a candidate named "orgs".
/** Path segments that look like logins but never belong to an account. */
export const GITHUB_RESERVED_LOGINS: ReadonlySet<string> = new Set([
  "about", "account", "apps", "collections", "contact", "enterprise",
  "explore", "features", "issues", "join", "login", "logout", "marketplace",
  "new", "notifications", "orgs", "premium", "pricing", "pulls", "readme",
  "search", "security", "settings", "site", "sitemap", "sponsors", "team",
  "topics", "trending",
]);

// Bounded by Inngest's per-run step budget, not by taste: each login costs one
// step plus a sleep per slice, so a larger batch needs child runs, not a bigger cap.
/** Logins accepted in one pasted submission. */
export const GITHUB_IMPORT_BATCH_MAX_LOGINS = 200;

// Bounds the server action's request body well inside Next's default limit.
/** Characters accepted in the raw paste before it is parsed. */
export const GITHUB_IMPORT_RAW_MAX_CHARACTERS = 50_000;

// An unrecognised line is stored verbatim so an admin can see what they pasted;
// a stray paragraph would otherwise become the row's whole login column.
/** Characters of a pasted token stored on an import item. */
export const GITHUB_IMPORT_ITEM_LOGIN_MAX_CHARACTERS = 120;

// The fan-out is the only place that knows how many profiles are queued, so it
// paces the load rather than leaning on the ingest lane's own per-run limits.
/** Import items processed between pauses in the fan-out. */
export const GITHUB_IMPORT_FANOUT_SLICE_SIZE = 10;

/** How long the fan-out waits between slices. */
export const GITHUB_IMPORT_FANOUT_SLICE_PAUSE = "30s";

/** Characters accepted in an import batch's free-text note. */
export const GITHUB_IMPORT_BATCH_NOTE_MAX_CHARACTERS = 200;
