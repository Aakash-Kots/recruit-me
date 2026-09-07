// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Inngest event names live here. Format: "<domain>/<subject>.<verb>". Reference
// these constants at every call site — never inline a string-literal event name.

/** Fired when a candidate connects GitHub or requests a resync. */
export const INNGEST_EVENT_GITHUB_ACCOUNT_INGEST = "github/account.ingest";

/** Fired when a bulk import successfully creates a candidate's GitHub account. */
export const INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST =
  "github/account.ingest-imported";

/** Fired when a resume finishes uploading to storage. */
export const INNGEST_EVENT_RESUME_PARSE = "resume/document.parse";

/** Fired when a resume finishes parsing and its prose is ready to decompose. */
export const INNGEST_EVENT_CLAIMS_EXTRACT = "claims/profile.extract";

/** Fired when new claims or new GitHub data invalidate existing verdicts. */
export const INNGEST_EVENT_CLAIMS_VERIFY = "claims/profile.verify";

/** Fired when a source row changes and its chunks need re-embedding. */
export const INNGEST_EVENT_CHUNKS_EMBED = "chunks/profile.embed";

/** Fired once a GitHub webhook delivery is verified and logged. */
export const INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS = "github/webhook.process";

/** Fired when an admin submits a batch of GitHub logins to import. */
export const INNGEST_EVENT_IMPORTS_BATCH_RUN = "imports/batch.run";
/** Fired when a candidate accepts an assessment and its repository must be created. */
export const INNGEST_EVENT_ASSESSMENT_PROVISION =
  "assessment/repository.provision";

/** Fired on submission or cancellation to downgrade the candidate to read access. */
export const INNGEST_EVENT_ASSESSMENT_FREEZE = "assessment/repository.freeze";

/** Fired on submission, and on demand, to re-read a repository's activity from GitHub. */
export const INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE =
  "assessment/activity.reconcile";
