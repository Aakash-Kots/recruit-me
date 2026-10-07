import { CAPTURE_EVIDENCE_KEY_PREFIXES } from "@/lib/constants/capture";
import { COMPANY_CHUNK_CITATION_KEY_PREFIX } from "@/lib/constants/company-context";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentEvalMilestone } from "@/lib/enums/assessment-evals";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { CaptureSearchField } from "@/lib/enums/capture-query";
import {
  CopilotActionCardBlockKind,
  CopilotActionCardSection,
  CopilotCitationKind,
  CopilotCompareField,
  CopilotCompareKind,
  CopilotDaypart,
  CopilotEntityKind,
  CopilotHistoryScope,
  CopilotSearchHitKind,
  CopilotToolEffect,
  CopilotToolName,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { CopilotMentionKind } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Wire version stamped on every copilot frame, bumped on any breaking frame change. */
export const COPILOT_PROTOCOL_VERSION = 1;

// A hard ceiling on model requests in one turn, so a tool loop cannot run forever;
// org-wide questions spend a round or two finding ids before the evidence tools run.
/** Most model requests one copilot turn may make before it must answer. */
export const COPILOT_MAX_TOOL_TURNS = 10;

/** Serialised tool results longer than this are truncated with a note. */
export const COPILOT_TOOL_RESULT_MAX_CHARS = 12_000;

// A capture tool fits its text or items to the cap minus this, so the fields around
// them never push the result into `truncateToolResult`.
/** Characters a capture tool's result keeps back for the fields beside its text or items. */
export const COPILOT_RESULT_ENVELOPE_CHARS = 600;

/** Longest user message the composer and socket accept. */
export const COPILOT_MESSAGE_MAX_CHARS = 4_000;

/** Turns one member may start in a rolling hour before theirs are refused. */
export const COPILOT_USER_RATE_LIMIT = 40;

/** Turns one organization may start in a rolling hour before all are refused. */
export const COPILOT_ORGANIZATION_RATE_LIMIT = 200;

/** Action decisions one member may send in a rolling hour, apart from the turn budget. */
export const COPILOT_ACTION_DECISION_RATE_LIMIT = 60;

/** The rolling window the copilot turn and decision limits count over. */
export const COPILOT_RATE_LIMIT_WINDOW_SECONDS = 60 * 60;

/** Wall time a single model request may take before it is abandoned. */
export const COPILOT_TIMEOUT_MS = 60_000;

// The client resets this on every server frame, so it fires only when a turn goes
// wholly silent. Sized above one request's timeout so a slow-but-live turn that
// emits its own failure frame is never pre-empted.
/** Longest a client turn may go without any server frame before it self-fails. */
export const COPILOT_TURN_WATCHDOG_MS = COPILOT_TIMEOUT_MS + 30_000;

/** Default and ceiling page sizes for the cursor-paged list tools. */
export const COPILOT_LIST_LIMIT_DEFAULT = 20;
export const COPILOT_LIST_LIMIT_MAX = 50;

/** Ceiling result count for `search_activity`. */
export const COPILOT_SEARCH_LIMIT_MAX = 50;

/** Longest a note body gets in `get_role_candidate` before it is clipped. */
export const COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS = 500;

/** Longest a role assessment's brief body gets in `get_role_assessment` before it is clipped. */
export const COPILOT_BRIEF_BODY_MAX_CHARS = 4_000;

/** Most find-and-replace edits one `update_role_assessment` proposal may carry. */
export const COPILOT_BRIEF_MAX_BODY_EDITS = 20;

// Enough for a full career history; a resume past it is clipped with a note.
/** Longest serialised resume `get_candidate_resume` returns before it is clipped. */
export const COPILOT_RESUME_MAX_CHARS = 8_000;

// A verdict never travels without what it does and does not mean.
/** What a claim verdict is, attached wherever claim verdicts leave the server. */
export const CLAIM_VERIFICATION_NOTE =
  "Model-adjudicated readings of the candidate's public GitHub against their resume claims. Not a score; unverified means no evidence either way, never a penalty.";

/** Longest one experience or project description gets in `get_candidate_resume`. */
export const COPILOT_RESUME_DESCRIPTION_MAX_CHARS = 800;

/** Longest name query `list_candidates` accepts. */
export const COPILOT_CANDIDATE_QUERY_MAX_CHARS = 100;

/** Fewest subjects one `compare` call lays side by side. */
export const COPILOT_COMPARE_MIN_SUBJECTS = 2;

/** Most subjects one `compare` call lays side by side. */
export const COPILOT_COMPARE_MAX_SUBJECTS = 4;

// Only facts a dashboard already shows: a model-made judgement has no field here,
// so asking `compare` for one is a validation error, not a quiet omission.
/** The facts `compare` offers for each kind of subject, in row order. */
export const COPILOT_COMPARE_FIELDS: Record<
  CopilotCompareKind,
  readonly CopilotCompareField[]
> = {
  [CopilotCompareKind.Assessment]: [
    CopilotCompareField.Status,
    CopilotCompareField.Environment,
    CopilotCompareField.SubmittedAt,
    CopilotCompareField.ActiveHours,
    CopilotCompareField.ExpectedHours,
    CopilotCompareField.CommitCount,
    CopilotCompareField.PullRequestCount,
    CopilotCompareField.ReviewCount,
    CopilotCompareField.AgentSessionCount,
    CopilotCompareField.PromptCount,
    CopilotCompareField.TerminalCommandCount,
  ],
  [CopilotCompareKind.Candidate]: [
    CopilotCompareField.Roles,
    CopilotCompareField.AssessmentsIssued,
    CopilotCompareField.AssessmentsSubmitted,
    CopilotCompareField.LatestAssessmentStatus,
    CopilotCompareField.LastActivity,
  ],
};

/** The row label each `compare` field carries. */
export const COPILOT_COMPARE_FIELD_LABELS: Record<CopilotCompareField, string> =
  {
    [CopilotCompareField.Status]: "Status",
    [CopilotCompareField.Environment]: "Environment",
    [CopilotCompareField.SubmittedAt]: "Submitted at",
    [CopilotCompareField.ActiveHours]: "Active hours",
    [CopilotCompareField.ExpectedHours]: "Expected hours",
    [CopilotCompareField.CommitCount]: "Commits",
    [CopilotCompareField.PullRequestCount]: "Pull requests",
    [CopilotCompareField.ReviewCount]: "Pull request reviews",
    [CopilotCompareField.AgentSessionCount]: "Agent sessions",
    [CopilotCompareField.PromptCount]: "Prompts",
    [CopilotCompareField.TerminalCommandCount]: "Terminal commands",
    [CopilotCompareField.Roles]: "Roles",
    [CopilotCompareField.AssessmentsIssued]: "Assessments issued",
    [CopilotCompareField.AssessmentsSubmitted]: "Assessments submitted",
    [CopilotCompareField.LatestAssessmentStatus]: "Latest assessment status",
    [CopilotCompareField.LastActivity]: "Last activity",
  };

/** Longest search query `search_activity` accepts. */
export const COPILOT_SEARCH_QUERY_MAX_CHARS = 200;

/** Default and ceiling match counts for `search_workspace`. */
export const COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT = 10;
export const COPILOT_ENTITY_SEARCH_LIMIT_MAX = 20;

/** Longest name query `search_workspace` accepts. */
export const COPILOT_ENTITY_SEARCH_QUERY_MAX_CHARS = 100;

/** Most entities one message may pin as focus. */
export const COPILOT_FOCUS_MAX_REFS = 5;

// A kind is offered only when recruiters know it by name from a page, a read tool
// takes its id (so pinning saves a search), and one picker row means one thing.
// Role candidates fail the last test, as do members the second. Order is group order.
/** The kinds the composer's @ picker searches, in the order it groups them. */
export const COPILOT_MENTION_KINDS: readonly CopilotMentionKind[] = [
  CopilotEntityKind.Candidate,
  CopilotEntityKind.Role,
  CopilotEntityKind.Assessment,
  CopilotEntityKind.RoleAssessment,
];

/** The heading over each kind's matches in the @ picker. */
export const COPILOT_MENTION_GROUP_LABELS: Record<CopilotMentionKind, string> =
  {
    [CopilotEntityKind.Candidate]: "Candidates",
    [CopilotEntityKind.Role]: "Roles",
    [CopilotEntityKind.Assessment]: "Assessments",
    [CopilotEntityKind.RoleAssessment]: "Role assessments",
  };

/** Most matches the @ picker shows for each kind. */
export const COPILOT_MENTION_RESULT_LIMIT = 5;

/** How long typing must pause before the @ picker searches. */
export const COPILOT_MENTION_DEBOUNCE_MS = 150;

// Past this, an `@` typed earlier is taken to be prose, so a stray one cannot hold
// the picker open over a whole paragraph.
/** Longest `@query` the composer still treats as a mention being typed. */
export const COPILOT_MENTION_QUERY_MAX_CHARS = 40;

// Short codes keep the `?focus=` deep link readable: `A:<id>,P:<id>`.
/** The prefix each entity kind carries in the `focus` query param. */
export const COPILOT_FOCUS_PARAM_PREFIX: Record<CopilotEntityKind, string> = {
  [CopilotEntityKind.Assessment]: "A",
  [CopilotEntityKind.Candidate]: "P",
  [CopilotEntityKind.Role]: "R",
  [CopilotEntityKind.RoleCandidate]: "L",
  [CopilotEntityKind.RoleAssessment]: "B",
};

// An evidence key rides in the link target, never the text, so a recruiter sees
// the model's description of the evidence rather than the key.
/** The scheme an answer's evidence citation links use: `[prompt at 14:32](cite:E:<id>)`. */
export const COPILOT_CITATION_LINK_SCHEME = "cite:";

// Every workspace record and evidence row is keyed by a UUID, so one in an answer's
// prose is always an id the recruiter should never have seen.
/** A record id as a regex source: any UUID. */
export const COPILOT_UUID_PATTERN =
  "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}";

/** Each kind of evidence key an answer may cite, as a regex source for the whole key. */
export const COPILOT_CITATION_KEY_PATTERNS: Readonly<
  Record<CopilotCitationKind, string>
> = {
  [CopilotCitationKind.SessionActivity]: `(?:${Object.values(CAPTURE_EVIDENCE_KEY_PREFIXES).join("|")})${COPILOT_UUID_PATTERN}`,
  [CopilotCitationKind.Commit]: "C:[0-9a-fA-F]{7,40}",
  [CopilotCitationKind.PullRequest]: "P:[1-9][0-9]*",
  [CopilotCitationKind.Milestone]: `T:(?:${Object.values(AssessmentEvalMilestone).join("|")})`,
  [CopilotCitationKind.CompanyDocument]: `${COMPANY_CHUNK_CITATION_KEY_PREFIX}${COPILOT_UUID_PATTERN}`,
};

/** What a citation chip's tooltip says its evidence is. */
export const COPILOT_CITATION_KIND_LABELS: Readonly<
  Record<CopilotCitationKind, string>
> = {
  [CopilotCitationKind.SessionActivity]: "From the candidate's session",
  [CopilotCitationKind.Commit]: "Commit",
  [CopilotCitationKind.PullRequest]: "Pull request",
  [CopilotCitationKind.Milestone]: "Assessment timeline",
  [CopilotCitationKind.CompanyDocument]: "Company document",
};

/** The query param a copilot deep link carries its pinned entities in. */
export const COPILOT_FOCUS_PARAM = "focus";

// Binds a token to this socket, so a token minted for another HMAC-signed socket
// sharing the secret is refused here.
/** The audience claim every copilot access token carries. */
export const COPILOT_ACCESS_TOKEN_AUDIENCE = "copilot";

/** How long a minted socket access token stays valid. */
export const COPILOT_ACCESS_TOKEN_TTL_MS = 10 * 60 * 1_000;

/** How often the socket sends a liveness ping. */
export const COPILOT_WS_PING_INTERVAL_MS = 30_000;

/** How long a socket may go without a pong before it is dropped. */
export const COPILOT_WS_PONG_TIMEOUT_MS = 10_000;

// Long enough to confirm tomorrow morning what was asked for this evening, short
// enough that a forgotten card cannot apply a change against a stale board.
/** How long a proposed copilot action stays confirmable. */
export const COPILOT_ACTION_TTL_MS = 24 * 60 * 60 * 1_000;

// A card with most of its day left keeps the countdown in a tooltip; inside the
// last hour it shows beside the buttons.
/** Minutes left under which a pending action card shows its expiry outright. */
export const COPILOT_ACTION_EXPIRY_SHOWN_UNDER_MINUTES = 60;

/** The verb a role candidate status change opens its headline and its Confirm with. */
export const COPILOT_ROLE_CANDIDATE_STATUS_VERBS: Record<
  RoleCandidateStatus,
  string
> = {
  [RoleCandidateStatus.Active]: "Reopen",
  [RoleCandidateStatus.Hired]: "Hire",
  [RoleCandidateStatus.Rejected]: "Reject",
  [RoleCandidateStatus.Withdrawn]: "Withdraw",
};

/** The verb a role assessment status change opens its headline and its Confirm with. */
export const COPILOT_ROLE_ASSESSMENT_STATUS_VERBS: Record<
  RoleAssessmentStatus,
  string
> = {
  [RoleAssessmentStatus.Active]: "Publish",
  [RoleAssessmentStatus.Draft]: "Move to draft",
  [RoleAssessmentStatus.Archived]: "Archive",
};

// Below this many rows, or with every row in one section, a card stays one table.
/** Rows from which an action card spanning several sections groups them by section. */
export const COPILOT_ACTION_CARD_GROUPED_MIN_ROWS = 7;

/** The heading a grouped action card gives each section. */
export const COPILOT_ACTION_CARD_SECTION_LABELS: Record<
  CopilotActionCardSection,
  string
> = {
  [CopilotActionCardSection.Basics]: "Basics",
  [CopilotActionCardSection.Setup]: "Setup",
  [CopilotActionCardSection.Brief]: "Brief",
  [CopilotActionCardSection.Grading]: "Grading",
};

/** The label over an action card's prose block. */
export const COPILOT_ACTION_CARD_BLOCK_LABELS: Record<
  CopilotActionCardBlockKind,
  string
> = {
  [CopilotActionCardBlockKind.Note]: "Note",
  [CopilotActionCardBlockKind.Brief]: "Brief",
  [CopilotActionCardBlockKind.BriefDiff]: "Brief",
};

/** Recent server frames kept per thread so a reconnecting tab can replay a live turn. */
export const COPILOT_REPLAY_RING_SIZE = 256;

/** The socket path on the Hono server the client connects to. */
export const COPILOT_WS_PATH = "/api/copilot/ws";

/** First reconnect backoff; doubles each attempt up to the ceiling. */
export const COPILOT_WS_RECONNECT_BASE_MS = 500;

/** The reconnect backoff ceiling, so a long outage still retries steadily. */
export const COPILOT_WS_RECONNECT_MAX_MS = 15_000;

/** Extra fraction of the backoff added at random so tabs do not reconnect in lockstep. */
export const COPILOT_WS_RECONNECT_JITTER_RATIO = 0.25;

/** Transient connect failures the client tolerates in a row before it gives up. */
export const COPILOT_RECONNECT_MAX_ATTEMPTS = 8;

// Providers send prose in uneven bursts; the answer types out at no less than this
// pace, and faster whenever it falls behind what has arrived.
/** The slowest a streamed answer is revealed, in characters per second. */
export const COPILOT_REVEAL_MIN_CHARS_PER_SECOND = 90;

/** How far a live answer's reveal may trail the text that has arrived. */
export const COPILOT_REVEAL_MAX_LAG_MS = 300;

/** How far the reveal may trail once the answer is complete, so it finishes promptly. */
export const COPILOT_REVEAL_DRAIN_LAG_MS = 120;

// Codes a retry cannot fix: the member is signed out or gone, the thread is not
// theirs to open or write, or the request itself is malformed.
/** Action error codes that close the copilot socket for good instead of retrying. */
export const COPILOT_PERMANENT_FAILURE_CODES: ReadonlySet<string> = new Set([
  "UNAUTHORIZED",
  "VALIDATION_ERROR",
  "ORGANIZATION_MEMBERSHIP_REQUIRED",
  "COPILOT_THREAD_NOT_FOUND",
  "COPILOT_READ_ONLY",
]);

// A thread is created on its first send, so it is titled from that message at once;
// this only shows while that first turn's row is being written.
/** The placeholder title a thread carries until its first message names it. */
export const COPILOT_DEFAULT_THREAD_TITLE = "New chat";

/** Threads the header shows as tabs, the open one included. */
export const COPILOT_TAB_LIMIT = 5;

/** Threads the History popover loads per page. */
export const COPILOT_HISTORY_PAGE_SIZE = 30;

// Everyone lists their own threads, deleted ones included; reading other members' is a manager's act.
/** The workspace roles allowed to list each History scope. */
export const COPILOT_HISTORY_SCOPE_ROLES: Record<
  CopilotHistoryScope,
  readonly OrganizationRole[]
> = {
  [CopilotHistoryScope.Mine]: Object.values(OrganizationRole),
  [CopilotHistoryScope.AllMembers]: ORGANIZATION_MANAGER_ROLES,
  [CopilotHistoryScope.Deleted]: Object.values(OrganizationRole),
};

/** Days a deleted thread stays restorable before the purge job removes it for good. */
export const COPILOT_DELETED_THREAD_RETENTION_DAYS = 30;

// Nightly: retention is measured in days, so a few hours' slack changes nothing.
/** When the deleted-thread purge runs. */
export const COPILOT_THREAD_PURGE_CRON = "0 4 * * *";

/** How many times the deleted-thread purge retries before giving up. */
export const COPILOT_THREAD_PURGE_RETRIES = 3;

// A backlog drains over successive nights rather than in one unbounded delete.
/** Most deleted threads one purge run removes. */
export const COPILOT_THREAD_PURGE_BATCH_SIZE = 500;

/** The empty-state greeting for each part of the viewer's local day. */
export const COPILOT_GREETING_BY_DAYPART: Record<CopilotDaypart, string> = {
  [CopilotDaypart.Morning]: "Good morning",
  [CopilotDaypart.Afternoon]: "Good afternoon",
  [CopilotDaypart.Evening]: "Good evening",
};

// Role and role assessment pages carry no context pill yet, so their entries stay empty.
/** Finished questions offered when the page opens with an entity pinned. */
export const COPILOT_FOCUS_STARTERS: Record<
  CopilotEntityKind,
  readonly string[]
> = {
  [CopilotEntityKind.Assessment]: [
    "What did they build first?",
    "How did they use the AI?",
    "Anything a reviewer should look at?",
  ],
  [CopilotEntityKind.Candidate]: [
    "Summarise their evidence",
    "Which roles are they in?",
  ],
  [CopilotEntityKind.Role]: [],
  [CopilotEntityKind.RoleCandidate]: [
    "Where are they stuck, and since when?",
    "Summarise the notes on them",
  ],
  [CopilotEntityKind.RoleAssessment]: [],
};

// The wire enum values are snake_case tool ids; recruiters read a plain line per
// call. A proposal only reaches the steps list when its preflight refused it.
/** The past-tense line the activity log shows for each finished copilot tool call. */
export const COPILOT_TOOL_DONE_LABELS: Record<CopilotToolName, string> = {
  [CopilotToolName.SearchWorkspace]: "Searched the workspace",
  [CopilotToolName.GetAssessmentOverview]: "Read an assessment overview",
  [CopilotToolName.ListCommits]: "Listed commits",
  [CopilotToolName.GetPullRequests]: "Read pull requests",
  [CopilotToolName.ListPrompts]: "Listed prompts",
  [CopilotToolName.ListAgentSessions]: "Listed agent sessions",
  [CopilotToolName.GetTranscriptWindow]: "Read part of a transcript",
  [CopilotToolName.ListTerminalCommands]: "Listed terminal commands",
  [CopilotToolName.GetReasoningGraph]: "Read the reasoning graph",
  [CopilotToolName.ResolveEvidence]: "Checked cited evidence",
  [CopilotToolName.SearchActivity]: "Searched a candidate's activity",
  [CopilotToolName.ListTurns]: "Found prompts",
  [CopilotToolName.GetWindow]: "Read part of a session",
  [CopilotToolName.ListChanges]: "Listed file changes",
  [CopilotToolName.ListRoles]: "Listed roles",
  [CopilotToolName.GetRole]: "Read a role",
  [CopilotToolName.GetRoleCandidate]: "Read a candidate on a role",
  [CopilotToolName.ListRoleAssessments]: "Listed role assessments",
  [CopilotToolName.GetRoleAssessment]: "Read a role assessment",
  [CopilotToolName.ListCandidates]: "Listed candidates",
  [CopilotToolName.GetCandidate]: "Read a candidate",
  [CopilotToolName.GetCandidateResume]: "Read a resume",
  [CopilotToolName.ListAssessments]: "Listed assessments",
  [CopilotToolName.Compare]: "Compared side by side",
  [CopilotToolName.SetRoleCandidateStatus]: "Proposed a status change",
  [CopilotToolName.AddRoleCandidateNote]: "Proposed a note",
  [CopilotToolName.CreateRole]: "Proposed a role",
  [CopilotToolName.ShortlistCandidate]: "Proposed a shortlist",
  [CopilotToolName.IssueAssessment]: "Proposed sending an assessment",
  [CopilotToolName.UpdateRole]: "Proposed a role edit",
  [CopilotToolName.CancelAssessment]: "Proposed a cancellation",
  [CopilotToolName.CompleteAssessment]: "Proposed completing an assessment",
  [CopilotToolName.AddRoleAssessment]:
    "Proposed adding an assessment to a role",
  [CopilotToolName.RemoveRoleAssessment]:
    "Proposed taking an assessment off a role",
  [CopilotToolName.UpdateRoleAssessment]: "Proposed an assessment edit",
  [CopilotToolName.SetRoleAssessmentStatus]:
    "Proposed publishing or archiving an assessment",
  [CopilotToolName.SearchCompanyContext]: "Searched company docs",
};

/** The present-tense line a turn shows while each copilot tool call is in flight. */
export const COPILOT_TOOL_LIVE_LABELS: Record<CopilotToolName, string> = {
  [CopilotToolName.SearchWorkspace]: "Searching the workspace…",
  [CopilotToolName.GetAssessmentOverview]: "Reading an assessment overview…",
  [CopilotToolName.ListCommits]: "Listing commits…",
  [CopilotToolName.GetPullRequests]: "Reading pull requests…",
  [CopilotToolName.ListPrompts]: "Listing prompts…",
  [CopilotToolName.ListAgentSessions]: "Listing agent sessions…",
  [CopilotToolName.GetTranscriptWindow]: "Reading part of a transcript…",
  [CopilotToolName.ListTerminalCommands]: "Listing terminal commands…",
  [CopilotToolName.GetReasoningGraph]: "Reading the reasoning graph…",
  [CopilotToolName.ResolveEvidence]: "Checking cited evidence…",
  [CopilotToolName.SearchActivity]: "Searching a candidate's activity…",
  [CopilotToolName.ListTurns]: "Finding prompts…",
  [CopilotToolName.GetWindow]: "Reading part of a session…",
  [CopilotToolName.ListChanges]: "Listing file changes…",
  [CopilotToolName.ListRoles]: "Listing roles…",
  [CopilotToolName.GetRole]: "Reading a role…",
  [CopilotToolName.GetRoleCandidate]: "Reading a candidate on a role…",
  [CopilotToolName.ListRoleAssessments]: "Listing role assessments…",
  [CopilotToolName.GetRoleAssessment]: "Reading a role assessment…",
  [CopilotToolName.ListCandidates]: "Listing candidates…",
  [CopilotToolName.GetCandidate]: "Reading a candidate…",
  [CopilotToolName.GetCandidateResume]: "Reading a resume…",
  [CopilotToolName.ListAssessments]: "Listing assessments…",
  [CopilotToolName.Compare]: "Comparing side by side…",
  [CopilotToolName.SetRoleCandidateStatus]: "Drafting a status change…",
  [CopilotToolName.AddRoleCandidateNote]: "Drafting a note…",
  [CopilotToolName.CreateRole]: "Drafting a role…",
  [CopilotToolName.ShortlistCandidate]: "Drafting a shortlist…",
  [CopilotToolName.IssueAssessment]: "Drafting an assessment invite…",
  [CopilotToolName.UpdateRole]: "Drafting a role edit…",
  [CopilotToolName.CancelAssessment]: "Drafting a cancellation…",
  [CopilotToolName.CompleteAssessment]: "Drafting an assessment completion…",
  [CopilotToolName.AddRoleAssessment]: "Drafting a new role assessment…",
  [CopilotToolName.RemoveRoleAssessment]: "Drafting an assessment removal…",
  [CopilotToolName.UpdateRoleAssessment]: "Drafting an assessment edit…",
  [CopilotToolName.SetRoleAssessmentStatus]: "Drafting a status change…",
  [CopilotToolName.SearchCompanyContext]: "Searching company docs…",
};

// Exhaustive so a new tool must say how it fails. The error the model saw is never
// shown: it is model-facing text, kept in the row and the server logs.
/** The line the activity log shows for each copilot tool call that failed or was cut off. */
export const COPILOT_TOOL_FAILED_LABELS: Record<CopilotToolName, string> = {
  [CopilotToolName.SearchWorkspace]: "Couldn't search the workspace",
  [CopilotToolName.GetAssessmentOverview]: "Couldn't open an assessment",
  [CopilotToolName.ListCommits]: "Couldn't list commits",
  [CopilotToolName.GetPullRequests]: "Couldn't read pull requests",
  [CopilotToolName.ListPrompts]: "Couldn't list prompts",
  [CopilotToolName.ListAgentSessions]: "Couldn't list agent sessions",
  [CopilotToolName.GetTranscriptWindow]: "Couldn't read a transcript",
  [CopilotToolName.ListTerminalCommands]: "Couldn't list terminal commands",
  [CopilotToolName.GetReasoningGraph]: "Couldn't read the reasoning graph",
  [CopilotToolName.ResolveEvidence]: "Couldn't check cited evidence",
  [CopilotToolName.SearchActivity]: "Couldn't search a candidate's activity",
  [CopilotToolName.ListTurns]: "Couldn't find prompts",
  [CopilotToolName.GetWindow]: "Couldn't read part of a session",
  [CopilotToolName.ListChanges]: "Couldn't list file changes",
  [CopilotToolName.ListRoles]: "Couldn't list roles",
  [CopilotToolName.GetRole]: "Couldn't open a role",
  [CopilotToolName.GetRoleCandidate]: "Couldn't open a candidate on a role",
  [CopilotToolName.ListRoleAssessments]: "Couldn't list role assessments",
  [CopilotToolName.GetRoleAssessment]: "Couldn't open a role assessment",
  [CopilotToolName.ListCandidates]: "Couldn't list candidates",
  [CopilotToolName.GetCandidate]: "Couldn't open a candidate",
  [CopilotToolName.GetCandidateResume]: "Couldn't read a resume",
  [CopilotToolName.ListAssessments]: "Couldn't list assessments",
  [CopilotToolName.Compare]: "Couldn't compare side by side",
  [CopilotToolName.SetRoleCandidateStatus]: "Couldn't propose a status change",
  [CopilotToolName.AddRoleCandidateNote]: "Couldn't propose a note",
  [CopilotToolName.CreateRole]: "Couldn't propose a role",
  [CopilotToolName.ShortlistCandidate]: "Couldn't propose a shortlist",
  [CopilotToolName.IssueAssessment]: "Couldn't propose sending an assessment",
  [CopilotToolName.UpdateRole]: "Couldn't propose a role edit",
  [CopilotToolName.CancelAssessment]: "Couldn't propose a cancellation",
  [CopilotToolName.CompleteAssessment]:
    "Couldn't propose completing an assessment",
  [CopilotToolName.AddRoleAssessment]:
    "Couldn't propose adding an assessment to a role",
  [CopilotToolName.RemoveRoleAssessment]:
    "Couldn't propose taking an assessment off a role",
  [CopilotToolName.UpdateRoleAssessment]: "Couldn't propose an assessment edit",
  [CopilotToolName.SetRoleAssessmentStatus]:
    "Couldn't propose publishing or archiving an assessment",
  [CopilotToolName.SearchCompanyContext]: "Couldn't search company docs",
};

// Fixed copy, never the error text: a failed frame's message carries model-chain
// diagnostics meant for the logs.
/** The line a failed turn's notice shows for each way a turn can end without an answer. */
export const COPILOT_TURN_FAILURE_COPY: Record<CopilotTurnFailure, string> = {
  [CopilotTurnFailure.Errored]: "Copilot hit a snag answering this.",
  [CopilotTurnFailure.Canceled]: "You stopped this answer.",
  [CopilotTurnFailure.UserRateLimited]:
    "You've reached your hourly Copilot limit. Try again later.",
  [CopilotTurnFailure.WorkspaceRateLimited]:
    "This workspace has reached its hourly Copilot limit. Try again later.",
};

// Exhaustive so a new tool must decide whether it writes: a proposal renders as an
// action card, is kept on replay and is rewritten to its action's current state.
/** Whether each copilot tool only reads or proposes a change for the recruiter to confirm. */
export const COPILOT_TOOL_EFFECT: Record<CopilotToolName, CopilotToolEffect> = {
  [CopilotToolName.SearchWorkspace]: CopilotToolEffect.Read,
  [CopilotToolName.GetAssessmentOverview]: CopilotToolEffect.Read,
  [CopilotToolName.ListCommits]: CopilotToolEffect.Read,
  [CopilotToolName.GetPullRequests]: CopilotToolEffect.Read,
  [CopilotToolName.ListPrompts]: CopilotToolEffect.Read,
  [CopilotToolName.ListAgentSessions]: CopilotToolEffect.Read,
  [CopilotToolName.GetTranscriptWindow]: CopilotToolEffect.Read,
  [CopilotToolName.ListTerminalCommands]: CopilotToolEffect.Read,
  [CopilotToolName.GetReasoningGraph]: CopilotToolEffect.Read,
  [CopilotToolName.ResolveEvidence]: CopilotToolEffect.Read,
  [CopilotToolName.SearchActivity]: CopilotToolEffect.Read,
  [CopilotToolName.ListTurns]: CopilotToolEffect.Read,
  [CopilotToolName.GetWindow]: CopilotToolEffect.Read,
  [CopilotToolName.ListChanges]: CopilotToolEffect.Read,
  [CopilotToolName.ListRoles]: CopilotToolEffect.Read,
  [CopilotToolName.GetRole]: CopilotToolEffect.Read,
  [CopilotToolName.GetRoleCandidate]: CopilotToolEffect.Read,
  [CopilotToolName.ListRoleAssessments]: CopilotToolEffect.Read,
  [CopilotToolName.GetRoleAssessment]: CopilotToolEffect.Read,
  [CopilotToolName.ListCandidates]: CopilotToolEffect.Read,
  [CopilotToolName.GetCandidate]: CopilotToolEffect.Read,
  [CopilotToolName.GetCandidateResume]: CopilotToolEffect.Read,
  [CopilotToolName.ListAssessments]: CopilotToolEffect.Read,
  [CopilotToolName.Compare]: CopilotToolEffect.Read,
  [CopilotToolName.SetRoleCandidateStatus]: CopilotToolEffect.Propose,
  [CopilotToolName.AddRoleCandidateNote]: CopilotToolEffect.Propose,
  [CopilotToolName.CreateRole]: CopilotToolEffect.Propose,
  [CopilotToolName.ShortlistCandidate]: CopilotToolEffect.Propose,
  [CopilotToolName.IssueAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.UpdateRole]: CopilotToolEffect.Propose,
  [CopilotToolName.CancelAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.CompleteAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.AddRoleAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.RemoveRoleAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.UpdateRoleAssessment]: CopilotToolEffect.Propose,
  [CopilotToolName.SetRoleAssessmentStatus]: CopilotToolEffect.Propose,
  [CopilotToolName.SearchCompanyContext]: CopilotToolEffect.Read,
};

// Exhaustive so every new tool must say which record it reads, keeping the steps
// summary's "Looked at 2 assessments" count honest.
/** The entity kind whose id each tool takes as an argument, or null for none. */
export const COPILOT_TOOL_ENTITY_ARG: Record<
  CopilotToolName,
  CopilotEntityKind | null
> = {
  [CopilotToolName.SearchWorkspace]: null,
  [CopilotToolName.GetAssessmentOverview]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListCommits]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetPullRequests]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListPrompts]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListAgentSessions]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetTranscriptWindow]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListTerminalCommands]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetReasoningGraph]: CopilotEntityKind.Assessment,
  [CopilotToolName.ResolveEvidence]: CopilotEntityKind.Assessment,
  [CopilotToolName.SearchActivity]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListTurns]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetWindow]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListChanges]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListRoles]: null,
  [CopilotToolName.GetRole]: CopilotEntityKind.Role,
  [CopilotToolName.GetRoleCandidate]: CopilotEntityKind.RoleCandidate,
  [CopilotToolName.ListRoleAssessments]: CopilotEntityKind.Role,
  [CopilotToolName.GetRoleAssessment]: CopilotEntityKind.RoleAssessment,
  [CopilotToolName.ListCandidates]: null,
  [CopilotToolName.GetCandidate]: CopilotEntityKind.Candidate,
  [CopilotToolName.GetCandidateResume]: CopilotEntityKind.Candidate,
  [CopilotToolName.ListAssessments]: null,
  [CopilotToolName.Compare]: null,
  [CopilotToolName.SetRoleCandidateStatus]: CopilotEntityKind.RoleCandidate,
  [CopilotToolName.AddRoleCandidateNote]: CopilotEntityKind.RoleCandidate,
  [CopilotToolName.CreateRole]: null,
  [CopilotToolName.ShortlistCandidate]: CopilotEntityKind.Role,
  [CopilotToolName.IssueAssessment]: CopilotEntityKind.RoleCandidate,
  [CopilotToolName.UpdateRole]: CopilotEntityKind.Role,
  [CopilotToolName.CancelAssessment]: CopilotEntityKind.Assessment,
  [CopilotToolName.CompleteAssessment]: CopilotEntityKind.Assessment,
  [CopilotToolName.AddRoleAssessment]: CopilotEntityKind.Role,
  [CopilotToolName.RemoveRoleAssessment]: CopilotEntityKind.RoleAssessment,
  [CopilotToolName.UpdateRoleAssessment]: CopilotEntityKind.RoleAssessment,
  [CopilotToolName.SetRoleAssessmentStatus]: CopilotEntityKind.RoleAssessment,
  [CopilotToolName.SearchCompanyContext]: null,
};

/** The tool argument that carries each entity kind's id. */
export const COPILOT_ENTITY_ARG_KEY: Record<CopilotEntityKind, string> = {
  [CopilotEntityKind.Assessment]: "assessmentId",
  [CopilotEntityKind.Candidate]: "candidateProfileId",
  [CopilotEntityKind.Role]: "roleId",
  [CopilotEntityKind.RoleCandidate]: "roleCandidateId",
  [CopilotEntityKind.RoleAssessment]: "roleAssessmentId",
};

/** The `search_activity` hit kind each capture search field reports as. */
export const COPILOT_CAPTURE_SEARCH_HIT_KINDS: Readonly<
  Record<CaptureSearchField, CopilotSearchHitKind>
> = {
  [CaptureSearchField.Prompt]: CopilotSearchHitKind.Prompt,
  [CaptureSearchField.Reply]: CopilotSearchHitKind.Prompt,
  [CaptureSearchField.Plan]: CopilotSearchHitKind.Prompt,
  [CaptureSearchField.AgentCommand]: CopilotSearchHitKind.TerminalCommand,
  [CaptureSearchField.TerminalCommand]: CopilotSearchHitKind.TerminalCommand,
  [CaptureSearchField.CommitMessage]: CopilotSearchHitKind.Commit,
  [CaptureSearchField.ScreenStep]: CopilotSearchHitKind.Recording,
  [CaptureSearchField.ScreenAi]: CopilotSearchHitKind.Recording,
  [CaptureSearchField.SaidAloud]: CopilotSearchHitKind.Recording,
};
