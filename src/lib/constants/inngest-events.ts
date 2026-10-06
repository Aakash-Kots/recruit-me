// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Inngest event names live here. Format: "<domain>/<subject>.<verb>". Reference
// these constants at every call site — never inline a string-literal event name.

/** Fired when a candidate connects GitHub or requests a resync. */
export const INNGEST_EVENT_GITHUB_ACCOUNT_INGEST = "github/account.ingest";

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

/** Fired when a candidate accepts an assessment and its repository must be created. */
export const INNGEST_EVENT_ASSESSMENT_PROVISION =
  "assessment/repository.provision";

/** Fired on submission or cancellation to downgrade the candidate to read access. */
export const INNGEST_EVENT_ASSESSMENT_FREEZE = "assessment/repository.freeze";

// A lighter sibling of the freeze: no mark, no sandbox, no telemetry wait, and no
// singleton, so it still runs while a freeze of the same assessment is sleeping.
/** Fired when a Start loses its race to a cancel or expiry, to take back the push it granted. */
export const INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE =
  "assessment/collaborator.downgrade";

/** Fired when a candidate presses Start on a timed assessment and its clock begins. */
export const INNGEST_EVENT_ASSESSMENT_STARTED = "assessment/clock.started";

/** Fired when a timed assessment is accepted, to expire it if nobody starts it by its start-by. */
export const INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED =
  "assessment/start-window.opened";

/** Fired when a submission opens a recorded follow-up, to email, remind, and expire it. */
export const INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED =
  "assessment/follow-up.opened";

/** Fired when a follow-up closes early, by completion, cancellation, or expiry. */
export const INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED =
  "assessment/follow-up.closed";

/** Fired on a recorded submission, to close its takes and stamp coverage once uploads stop. */
export const INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE =
  "assessment-recording/recording.finalize";

/** Fired once a recording is finalized: its takes closed and its coverage stamped. */
export const INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED =
  "assessment-recording/recording.finalized";

/** Fired on submission, and on demand, to re-read a repository's activity from GitHub. */
export const INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE =
  "assessment/activity.reconcile";

/** Fired once per collected submission, to create one run per pinned eval and freeze its session record. */
export const INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED =
  "assessment/evals.requested";

/** Fired per pending eval run, and again on every re-run, to judge it. */
export const INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED =
  "assessment/eval-run.requested";

/** Fired when an eval run reaches a terminal status, to request the runs that were waiting on it. */
export const INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED =
  "assessment/eval-run.finished";

/** Fired once per confirmed upload or changed pulled document, to normalize and version it. */
export const INNGEST_EVENT_COMPANY_DOCUMENT_INGEST =
  "company-context/document.ingest";

/** Fired after each ingest run, to split, situate and embed the document's current version. */
export const INNGEST_EVENT_COMPANY_DOCUMENT_INDEX =
  "company-context/document.index";

/** Fired to run one bounded page of a company source sync; re-sent by itself until the source is caught up. */
export const INNGEST_EVENT_COMPANY_SOURCE_SYNC = "company-context/source.sync";

/** Fired after a scope's capture events or external inputs change, to project it into L1. */
export const INNGEST_EVENT_CAPTURE_SCOPE_APPENDED = "capture/scope.appended";

/** Fired after a projector version bump, to re-project every stale scope. */
export const INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED =
  "capture/projection.replay-requested";

/** Fired once a session record is ready, per eager kind, to label its items with a model. */
export const INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED =
  "capture/annotation.requested";
