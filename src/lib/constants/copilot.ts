import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  CopilotDaypart,
  CopilotEntityKind,
  CopilotHistoryScope,
  CopilotRankingPolicy,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { OrganizationRole } from "@/lib/enums/organizations";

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

/** Longest user message the composer and socket accept. */
export const COPILOT_MESSAGE_MAX_CHARS = 4_000;

/** Turns one member may start in a rolling hour before theirs are refused. */
export const COPILOT_USER_RATE_LIMIT = 40;

/** Turns one organization may start in a rolling hour before all are refused. */
export const COPILOT_ORGANIZATION_RATE_LIMIT = 200;

/** The rolling window both copilot turn limits count over. */
export const COPILOT_RATE_LIMIT_WINDOW_SECONDS = 60 * 60;

/** Wall time a single model request may take before it is abandoned. */
export const COPILOT_TIMEOUT_MS = 60_000;

// The client resets this on every server frame, so it fires only when a turn goes
// wholly silent. Sized above one request's timeout so a slow-but-live turn that
// emits its own failure frame is never pre-empted.
/** Longest a client turn may go without any server frame before it self-fails. */
export const COPILOT_TURN_WATCHDOG_MS = COPILOT_TIMEOUT_MS + 30_000;

/** Most transcript rows `get_transcript_window` returns in one call. */
export const COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS = 60;

/** Most evidence keys `resolve_evidence` accepts in one call. */
export const COPILOT_RESOLVE_EVIDENCE_MAX_KEYS = 20;

/** Default and ceiling page sizes for the cursor-paged list tools. */
export const COPILOT_LIST_LIMIT_DEFAULT = 20;
export const COPILOT_LIST_LIMIT_MAX = 50;

/** Default and ceiling result counts for `search_activity`. */
export const COPILOT_SEARCH_LIMIT_DEFAULT = 20;
export const COPILOT_SEARCH_LIMIT_MAX = 50;

/** Longest search query `search_activity` accepts. */
export const COPILOT_SEARCH_QUERY_MAX_CHARS = 200;

/** Default and ceiling match counts for `search_workspace`. */
export const COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT = 10;
export const COPILOT_ENTITY_SEARCH_LIMIT_MAX = 20;

/** Longest name query `search_workspace` accepts. */
export const COPILOT_ENTITY_SEARCH_QUERY_MAX_CHARS = 100;

/** Most entities one message may pin as focus. */
export const COPILOT_FOCUS_MAX_REFS = 5;

// Short codes keep the `?focus=` deep link readable: `A:<id>,P:<id>`.
/** The prefix each entity kind carries in the `focus` query param. */
export const COPILOT_FOCUS_PARAM_PREFIX: Record<CopilotEntityKind, string> = {
  [CopilotEntityKind.Assessment]: "A",
  [CopilotEntityKind.Candidate]: "P",
  [CopilotEntityKind.Role]: "R",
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

/** Threads the History sheet loads per page. */
export const COPILOT_HISTORY_PAGE_SIZE = 30;

// Everyone lists their own threads; reading other members' is a manager's act.
/** The workspace roles allowed to list each History scope. */
export const COPILOT_HISTORY_SCOPE_ROLES: Record<
  CopilotHistoryScope,
  readonly OrganizationRole[]
> = {
  [CopilotHistoryScope.Mine]: Object.values(OrganizationRole),
  [CopilotHistoryScope.AllMembers]: ORGANIZATION_MANAGER_ROLES,
};

/** The empty-state greeting for each part of the viewer's local day. */
export const COPILOT_GREETING_BY_DAYPART: Record<CopilotDaypart, string> = {
  [CopilotDaypart.Morning]: "Good morning",
  [CopilotDaypart.Afternoon]: "Good afternoon",
  [CopilotDaypart.Evening]: "Good evening",
};

// Only assessment focus is answerable by today's assessment tools; the candidate
// and role entries fill in once their tools and context pills exist.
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
  [CopilotEntityKind.Candidate]: [],
  [CopilotEntityKind.Role]: [],
};

/** The ranking policy every workspace runs under in v1. */
export const COPILOT_DEFAULT_RANKING_POLICY = CopilotRankingPolicy.FactsOnly;

/** The line under each completed answer stating what the copilot will not conclude. */
export const COPILOT_POLICY_FOOTNOTE: Record<CopilotRankingPolicy, string> = {
  [CopilotRankingPolicy.FactsOnly]: "Facts only. Copilot doesn't rank candidates.",
};

// The wire enum values are snake_case tool ids; recruiters read a plain label.
/** The recruiter-facing label for each copilot tool. */
export const COPILOT_TOOL_LABELS: Record<CopilotToolName, string> = {
  [CopilotToolName.SearchWorkspace]: "Search the workspace",
  [CopilotToolName.GetAssessmentOverview]: "Read the assessment overview",
  [CopilotToolName.ListCommits]: "List commits",
  [CopilotToolName.GetPullRequests]: "Read pull requests",
  [CopilotToolName.GetHumanReview]: "Read the human review",
  [CopilotToolName.ListPrompts]: "List prompts",
  [CopilotToolName.ListAgentSessions]: "List agent sessions",
  [CopilotToolName.GetTranscriptWindow]: "Read a transcript window",
  [CopilotToolName.ListTerminalCommands]: "List terminal commands",
  [CopilotToolName.GetReasoningGraph]: "Read the reasoning graph",
  [CopilotToolName.ResolveEvidence]: "Resolve evidence",
  [CopilotToolName.SearchActivity]: "Search activity",
};

// Exhaustive so every new tool must say which record it reads, keeping the steps
// summary's "Read 2 assessments" count honest.
/** The entity kind whose id each tool takes as an argument, or null for none. */
export const COPILOT_TOOL_ENTITY_ARG: Record<
  CopilotToolName,
  CopilotEntityKind | null
> = {
  [CopilotToolName.SearchWorkspace]: null,
  [CopilotToolName.GetAssessmentOverview]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListCommits]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetPullRequests]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetHumanReview]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListPrompts]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListAgentSessions]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetTranscriptWindow]: CopilotEntityKind.Assessment,
  [CopilotToolName.ListTerminalCommands]: CopilotEntityKind.Assessment,
  [CopilotToolName.GetReasoningGraph]: CopilotEntityKind.Assessment,
  [CopilotToolName.ResolveEvidence]: CopilotEntityKind.Assessment,
  [CopilotToolName.SearchActivity]: CopilotEntityKind.Assessment,
};

/** The tool argument that carries each entity kind's id. */
export const COPILOT_ENTITY_ARG_KEY: Record<CopilotEntityKind, string> = {
  [CopilotEntityKind.Assessment]: "assessmentId",
  [CopilotEntityKind.Candidate]: "candidateProfileId",
  [CopilotEntityKind.Role]: "roleId",
};
