import type { AssessmentStatus } from "@/lib/enums/assessments";
import type {
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import type {
  AssessmentChatConnectionStatus,
  AssessmentChatDispatchKind,
  RecruiterChatSearchHitKind,
} from "@/lib/enums/recruiter-chat";
import type {
  AgentMessageRole,
  ReasoningConfidence,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import type {
  AssessmentChatServerFrame,
  CopilotMessagePayload,
  ReasoningEdge,
  ReasoningOpenThread,
} from "@/lib/schemas";
import type {
  AssessmentMetrics,
  AssessmentMilestones,
} from "@/lib/types/assessments";
import type {
  WorkbenchMetricsView,
  WorkbenchPromptView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The claims to sign plus the secret to sign them with. */
export type MintAssessmentChatAccessTokenInput = {
  threadId: string;
  assessmentId: string;
  organizationId: string;
  userId: string;
  /** The HMAC secret, passed in so this bundle-safe module never reads env. */
  accessSecret: string;
};

/** A minted token and the epoch-ms it expires, so the client can refresh in time. */
export type MintedAssessmentChatAccessToken = {
  token: string;
  expiresAt: number;
};

/** A token to verify plus the secret it should have been signed with. */
export type VerifyAssessmentChatAccessTokenInput = {
  token: string;
  accessSecret: string;
};

/** What `mintAssessmentChatAccess` returns to the client to open the socket. */
export type AssessmentChatAccess = {
  threadId: string;
  wsUrl: string;
  token: string;
};

/** One thread in the switcher, newest-first, with attribution. */
export type AssessmentChatThreadSummary = {
  id: string;
  title: string;
  /** The creator's name, or null when the account is gone. */
  createdByName: string | null;
  /** ISO timestamp of the thread's last message, for ordering and display. */
  lastMessageAt: string;
};

// A history row as the model-message builder consumes it: the persisted row minus
// its infrastructure columns, so the pure builder never imports the DB row type.
/** One persisted chat message reduced to what rebuilding the model transcript needs. */
export type AssessmentChatHistoryMessage = {
  ordinal: number;
  role: CopilotMessageRole;
  status: CopilotMessageStatus;
  payload: CopilotMessagePayload;
};

/** A rendered text row: a user prompt or an assistant answer. */
export type AssessmentChatTextMessageView = {
  kind: CopilotMessagePayloadKind.Text;
  ordinal: number;
  role: CopilotMessageRole.User | CopilotMessageRole.Assistant;
  status: CopilotMessageStatus;
  text: string;
  /** The model round's thinking; empty on user rows and non-reasoning rounds. */
  reasoning: string;
};

/** A rendered tool row: one call and its truncated result, shown as a card. */
export type AssessmentChatToolMessageView = {
  kind: CopilotMessagePayloadKind.Tool;
  ordinal: number;
  /** Streaming until the result lands; failed when the turn died first. */
  status: CopilotMessageStatus;
  callId: string;
  name: CopilotToolName;
  args: unknown;
  /** Null until the `tool_result` frame or the persisted row supplies it. */
  result: string | null;
  truncated: boolean;
  /** The call failed recoverably and `result` is the error the model was shown. */
  isError: boolean;
};

/** One row the chat surface renders, discriminated on payload kind. */
export type AssessmentChatMessageView =
  | AssessmentChatTextMessageView
  | AssessmentChatToolMessageView;

/** A loaded thread's identity and its full message history. */
export type LoadedAssessmentChatThread = {
  threadId: string;
  title: string;
  messages: AssessmentChatMessageView[];
};

/** The chat store's state for the one thread the overlay is showing. */
export type AssessmentChatState = {
  threadId: string | null;
  /** Rendered rows, kept sorted by ordinal. */
  messages: AssessmentChatMessageView[];
  /** The highest server `seq` folded, replayed from on reconnect; null before any. */
  lastSeq: number | null;
  connection: AssessmentChatConnectionStatus;
  /** True while an assistant turn is streaming, so the composer shows Stop. */
  isTurnActive: boolean;
  /** A turn-level failure message, cleared when the next turn starts. */
  error: string | null;
};

/** What the chat socket hook needs to authorize and open its stream. */
export type UseAssessmentChatSocketInput = {
  organizationId: string;
  assessmentId: string;
};

// Everything the overlay drives the socket with; the rendered thread state is read
// from the store, so the handle carries only actions and the switcher's thread list.
/** The imperative handle the chat socket hook returns to the overlay. */
export type AssessmentChatSocketHandle = {
  /** The assessment's threads for the switcher, refreshed as turns complete. */
  threads: AssessmentChatThreadSummary[];
  /** Attach to an existing thread, or start a fresh one when null. */
  openThread: (threadId: string | null) => void;
  /** Send a prompt, optimistically appending it before the socket persists it. */
  sendMessage: (text: string) => void;
  /** Abort the in-flight turn; the server persists whatever it had streamed. */
  cancel: () => void;
  /** Reload the switcher's thread list on demand, returning it newest-first. */
  refreshThreads: () => Promise<AssessmentChatThreadSummary[]>;
};

/** One action the chat reducer folds into `AssessmentChatState`. */
export type AssessmentChatDispatch =
  | { kind: AssessmentChatDispatchKind.ThreadReset }
  | {
      kind: AssessmentChatDispatchKind.ThreadLoaded;
      thread: LoadedAssessmentChatThread;
    }
  | {
      kind: AssessmentChatDispatchKind.ConnectionChanged;
      connection: AssessmentChatConnectionStatus;
    }
  // Optimistic: the recruiter sees their prompt before the socket persists it; the
  // ordinal mirrors the server's `max + 1` so the real row lands in the same slot.
  | { kind: AssessmentChatDispatchKind.UserMessageSent; text: string }
  | {
      kind: AssessmentChatDispatchKind.ServerFrame;
      frame: AssessmentChatServerFrame;
    }
  // The client watchdog fired: a turn went silent with no terminal frame, so the
  // streaming row is failed locally and the recruiter is offered a retry.
  | { kind: AssessmentChatDispatchKind.TurnTimedOut; message: string };

// /////////////////////////////////////////////
/* Types — tool results */
// /////////////////////////////////////////////

// Counts of everything the other tools can page through, so the model can decide
// whether a listing is worth fetching before it spends a tool turn on one.
/** How many of each record the assessment holds, for `get_assessment_overview`. */
export type AssessmentChatOverviewCounts = {
  commits: number;
  pullRequests: number;
  prompts: number;
  agentSessions: number;
};

/** The curated assessment summary `get_assessment_overview` returns. */
export type AssessmentChatOverview = {
  title: string;
  briefVersion: number;
  status: AssessmentStatus;
  disclosureVersion: number | null;
  candidateName: string;
  dueAt: string | null;
  isOverdue: boolean;
  milestones: AssessmentMilestones;
  metrics: AssessmentMetrics;
  /** Present only on a V2 assessment whose workbench mirror is available. */
  workbenchMetrics: WorkbenchMetricsView | null;
  counts: AssessmentChatOverviewCounts;
};

/** One counted commit as `list_commits` returns it, keyed by its sha. */
export type AssessmentChatCommit = {
  /** `C:<sha>`. */
  key: string;
  sha: string;
  /** The first line of the commit message. */
  summary: string;
  authoredAt: string;
  additions: number;
  deletions: number;
  isCandidateAuthored: boolean;
  isBaseline: boolean;
};

/** One cursor-paged page of commits. */
export type AssessmentChatCommitPage = {
  commits: AssessmentChatCommit[];
  /** The cursor to pass for the next page, or null at the end. */
  nextCursor: string | null;
  totalCount: number;
};

/** One prompt as `list_prompts` returns it, keyed by its session event. */
export type AssessmentChatPromptEntry = {
  /** `E:<sessionEventId>`. */
  key: string;
  prompt: WorkbenchPromptView;
};

/** One cursor-paged page of prompts. */
export type AssessmentChatPromptPage = {
  prompts: AssessmentChatPromptEntry[];
  nextCursor: string | null;
  totalCount: number;
};

/** One terminal command as `list_terminal_commands` returns it, keyed by its event. */
export type AssessmentChatTerminalCommand = {
  /** `E:<sessionEventId>`. */
  key: string;
  command: string;
  worktreeName: string | null;
  exitCode: number | null;
  durationMs: number | null;
  occurredAt: string;
};

/** One cursor-paged page of terminal commands. */
export type AssessmentChatTerminalCommandPage = {
  commands: AssessmentChatTerminalCommand[];
  nextCursor: string | null;
  totalCount: number;
};

/** One compacted transcript row as `get_transcript_window` returns it. */
export type AssessmentChatTranscriptRow = {
  /** `M:<agentSessionId>#<ordinal>`. */
  key: string;
  ordinal: number;
  role: AgentMessageRole;
  occurredAt: string;
  /** A single collapsed line; edit bodies and non-error tool output are dropped. */
  text: string;
};

/** A bounded window of one agent session's compacted transcript. */
export type AssessmentChatTranscriptWindow = {
  rows: AssessmentChatTranscriptRow[];
  /** True when the requested span was clamped to the row cap. */
  clampedToLimit: boolean;
};

/** One reasoning node with its evidence rendered as resolvable keys. */
export type AssessmentChatReasoningNode = {
  id: string;
  kind: ReasoningStepKind;
  title: string;
  summary: string;
  startedAt: string;
  endedAt: string;
  confidence: ReasoningConfidence;
  evidenceKeys: string[];
};

/** The latest reasoning-graph snapshot as `get_reasoning_graph` returns it. */
export type AssessmentChatReasoningGraph = {
  nodes: AssessmentChatReasoningNode[];
  edges: ReasoningEdge[];
  /** Null when the caller did not ask for the narrative. */
  narrative: string | null;
  openThreads: ReasoningOpenThread[];
  asOf: string;
  isFinal: boolean;
};

/** One key `resolve_evidence` was asked about and what it points at. */
export type AssessmentChatEvidenceResolution = {
  key: string;
  found: boolean;
  /** A compact one-line rendering of the underlying item, or null when not found. */
  summary: string | null;
};

/** One `search_activity` hit, keyed so the recruiter can resolve or cite it. */
export type AssessmentChatSearchHit = {
  key: string;
  kind: RecruiterChatSearchHitKind;
  /** The matched text, clipped to a short span around nothing in particular. */
  snippet: string;
};

/** The hits `search_activity` returns, newest and most relevant first. */
export type AssessmentChatSearchResults = {
  hits: AssessmentChatSearchHit[];
};
