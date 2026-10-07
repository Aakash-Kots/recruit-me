import type {
  RoleAssessmentStatus,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { ClaimVerdict } from "@/lib/enums/claims";
import type {
  CopilotActionCardBlockKind,
  CopilotCitationKind,
  CopilotActionCardLayout,
  CopilotActionCardRowKind,
  CopilotActionCardSection,
  CopilotActionCardValueKind,
  CopilotActionDecision,
  CopilotActionListItemChange,
  CopilotActionStatus,
  CopilotCompareField,
  CopilotCompareKind,
  CopilotConnectionStatus,
  CopilotDispatchKind,
  CopilotEntityKind,
  CopilotHistoryBucket,
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
  CopilotSearchHitKind,
  CopilotTabKind,
  CopilotThreadAccess,
  CopilotToolName,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import type {
  CaptureCapability,
  CaptureMetricName,
  CaptureSource,
} from "@/lib/enums/capture";
import type {
  CaptureQueryResultKind,
  CaptureSearchField,
} from "@/lib/enums/capture-query";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { ChangeEvent, KeyboardEvent, SyntheticEvent } from "react";
import type { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import type {
  BriefBodyEdit,
  CodeTaskReference,
  CopilotActionPreview,
  CopilotActionView,
  CopilotEntity,
  CopilotMessagePayload,
  CopilotServerFrame,
  CopilotThreadCursor,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type {
  AssessmentMetrics,
  AssessmentMilestones,
} from "@/lib/types/assessments";
import type {
  CaptureAnnotationValue,
  StoredEnumValue,
} from "@/lib/types/capture";
import type {
  CaptureChangeListItem,
  CaptureQueryUnavailable,
  CaptureTurnListItem,
} from "@/lib/types/capture-query";
import type { CandidateSimulationExercise } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The claims to sign plus the secret to sign them with. */
export type MintCopilotAccessTokenInput = {
  threadId: string;
  organizationId: string;
  userId: string;
  access: CopilotThreadAccess;
  /** The HMAC secret, passed in so this bundle-safe module never reads env. */
  accessSecret: string;
};

/** A minted token and the epoch-ms it expires, so the client can refresh in time. */
export type MintedCopilotAccessToken = {
  token: string;
  expiresAt: number;
};

/** A token to verify plus the secret it should have been signed with. */
export type VerifyCopilotAccessTokenInput = {
  token: string;
  accessSecret: string;
};

/** What `mintCopilotAccess` returns to the client to open the socket. */
export type CopilotAccess = {
  threadId: string;
  wsUrl: string;
  token: string;
};

// The org and the actor gate every read; the guard proves the assessment is this
// workspace's before any evidence helper is handed its id.
/** An assessment the copilot has confirmed the workspace owns, with its disclosure. */
export type CopilotAssessmentScope = {
  assessmentId: string;
  organizationId: string;
  status: AssessmentStatus;
  disclosureVersion: AssessmentDisclosureVersion;
};

// Search merges several kinds into one recency order, so each match keeps the
// timestamp it sorts by until the merged list is cut to the limit.
/** A workspace record a copilot query found, with when it last changed. */
export type CopilotEntityMatch = CopilotEntity & {
  updatedAt: Date;
};

/** The results `search_workspace` returns, most recently updated first. */
export type CopilotEntitySearchResults = {
  matches: CopilotEntity[];
};

// Role candidate is deliberately absent: its label is its candidate's name, so a picker row
// for it would be indistinguishable from the candidate's. Links still pin role candidates.
/** The entity kinds the composer's @ picker offers. */
export type CopilotMentionKind =
  | CopilotEntityKind.Candidate
  | CopilotEntityKind.Role
  | CopilotEntityKind.Assessment
  | CopilotEntityKind.RoleAssessment;

/** One kind's matches in the @ picker. */
export type CopilotMentionGroup = {
  kind: CopilotMentionKind;
  matches: CopilotEntity[];
};

/** The @ picker's matches, grouped in picker order with empty groups dropped. */
export type CopilotMentionSearchResults = {
  groups: CopilotMentionGroup[];
};

/** An `@query` being typed: where its `@` sits and the text after it, up to the caret. */
export type CopilotMentionQuery = {
  start: number;
  query: string;
};

/** The draft once a picked mention's `@query` is cut out, and where the caret lands. */
export type CopilotMentionRemoval = {
  text: string;
  caret: number;
};

// Typing `@` keeps focus in the textarea, which forwards the picker's keys to it.
/** What the @ picker shows and reports back. */
export type CopilotMentionPickerControl = {
  isOpen: boolean;
  onClose: () => void;
  /** Matches with already-pinned entities removed. */
  groups: CopilotMentionGroup[];
  isPending: boolean;
  error: string | null;
  /** The highlighted row's key, or empty when there are no rows. */
  activeKey: string;
  onActiveKeyChange: (key: string) => void;
  onPick: (entity: CopilotEntity) => void;
};

/** The @ picker's latest matches and the calls that refresh or drop them. */
export type CopilotMentionSearchHandle = {
  groups: CopilotMentionGroup[];
  isPending: boolean;
  error: string | null;
  /** Search for a query once typing pauses, superseding any search not yet answered. */
  search: (query: string) => void;
  /** Drop the matches and any search still waiting, as the picker closes. */
  clear: () => void;
};

/** The composer's hooks into the @ picker: textarea handlers and the picker itself. */
export type CopilotMentionsHandle = {
  onTextareaChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onTextareaSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => void;
  /** Handle a key meant for the open picker; false leaves it to the composer. */
  onTextareaKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  picker: CopilotMentionPickerControl;
};

// A history row as the model-message builder consumes it: the persisted row minus
// its infrastructure columns, so the pure builder never imports the DB row type.
/** One persisted copilot message reduced to what rebuilding the model transcript needs. */
export type CopilotHistoryMessage = {
  ordinal: number;
  role: CopilotMessageRole;
  status: CopilotMessageStatus;
  payload: CopilotMessagePayload;
  /** The action a proposal tool row created, whose current state replaces its result. */
  action: CopilotActionView | null;
};

/** A rendered user prompt with the entities pinned to it. */
export type CopilotUserMessageView = {
  kind: CopilotMessagePayloadKind.User;
  ordinal: number;
  /** Streaming while optimistic; `user_accepted` completes it with the server's copy. */
  status: CopilotMessageStatus;
  text: string;
  /** The draft's chips while optimistic, then the ones the server resolved. */
  focus: CopilotEntity[];
  /** ISO instant: the client's send while optimistic, then the stored row's. */
  sentAt: string;
};

/** A rendered assistant answer: one model round's prose; its stored reasoning is never shown. */
export type CopilotTextMessageView = {
  kind: CopilotMessagePayloadKind.Text;
  ordinal: number;
  status: CopilotMessageStatus;
  text: string;
  /** Wall time from the turn's prompt to this round completing; null until it has. */
  durationMs: number | null;
  /** Why the round ended without an answer; null unless it failed. */
  failure: CopilotTurnFailure | null;
};

/** A rendered tool row: one call and its truncated result, shown as a card. */
export type CopilotToolMessageView = {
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
  /** The pending change a proposal tool stored; null for reads and refused proposals. */
  action: CopilotActionView | null;
};

/** One row the copilot renders, discriminated on payload kind. */
export type CopilotMessageView =
  | CopilotUserMessageView
  | CopilotTextMessageView
  | CopilotToolMessageView;

/** One question and everything the copilot did to answer it, grouped for rendering. */
export type CopilotTurnView = {
  user: CopilotUserMessageView;
  /** The turn's read tool calls, in call order. */
  steps: CopilotToolMessageView[];
  /** The turn's proposal tool calls, in call order, each rendered as an action card. */
  actions: CopilotToolMessageView[];
  /** The turn's prose rounds, in ordinal order. */
  segments: CopilotTextMessageView[];
  /** Failed covers a canceled turn too; both leave a failed row behind. */
  status: CopilotMessageStatus;
  /** Set only on a completed turn. */
  durationMs: number | null;
  /** Why the turn ended without an answer; null unless it failed. */
  failure: CopilotTurnFailure | null;
};

/** The author of a listed copilot thread. */
export type CopilotThreadAuthor = {
  userId: string;
  name: string;
};

/** One row of the History popover, or one of the header's recent tabs. */
export type CopilotThreadSummary = {
  id: string;
  title: string;
  lastMessageAt: Date;
  createdAt: Date;
  /** Set once the author deletes it; the thread is restorable until the purge. */
  deletedAt: Date | null;
  author: CopilotThreadAuthor;
};

/** A header tab for a saved thread, linking to it. */
export type CopilotThreadTab = {
  kind: CopilotTabKind.Thread;
  threadId: string;
  title: string;
  isActive: boolean;
  /** A manager reading a colleague's thread, opened from History. */
  isReader: boolean;
};

/** The header tab for a new chat whose thread the first send has not created yet. */
export type CopilotDraftTab = {
  kind: CopilotTabKind.Draft;
  /** The first message's derived title once sent; null before. */
  title: string | null;
};

/** One pill in the copilot header's tab strip. */
export type CopilotTab = CopilotThreadTab | CopilotDraftTab;

/** The open thread, which always gets a tab even when it is not among the recent ones. */
export type CopilotCurrentThread = {
  kind: CopilotTabKind.Thread;
  threadId: string;
  title: string;
  /** Null for a new chat whose thread the first send just created. */
  createdAt: Date | null;
  isReader: boolean;
};

/** What the open session contributes to the tab strip. */
export type CopilotCurrentTab = CopilotCurrentThread | CopilotDraftTab;

/** One page of History, and where the next one starts when there is more. */
export type CopilotThreadPage = {
  threads: CopilotThreadSummary[];
  nextCursor: CopilotThreadCursor | null;
};

/** History threads that fall in one recency bucket. */
export type CopilotThreadGroup = {
  bucket: CopilotHistoryBucket;
  threads: CopilotThreadSummary[];
};

/** A loaded thread's identity, the viewer's access, and its full message history. */
export type LoadedCopilotThread = {
  threadId: string;
  title: string;
  createdAt: Date;
  access: CopilotThreadAccess;
  /** The author's name, shown to a reading manager; null when the account is gone. */
  authorName: string | null;
  messages: CopilotMessageView[];
};

/** Why the socket stopped for good, and whether a retry could still help. */
export type CopilotConnectionClosure = {
  reason: string;
  /** False when the thread is gone or not the viewer's, so only a new chat helps. */
  canReconnect: boolean;
};

/** The copilot reducer's state for the one thread the page is showing. */
export type CopilotState = {
  threadId: string | null;
  /** Rendered rows, kept sorted by ordinal. */
  messages: CopilotMessageView[];
  /** The highest server `seq` folded, replayed from on reconnect; null before any. */
  lastSeq: number | null;
  connection: CopilotConnectionStatus;
  /** Set once the socket has given up; cleared by the next load or reset. */
  closure: CopilotConnectionClosure | null;
  /** True while an assistant turn is streaming, so the composer shows Stop. */
  isTurnActive: boolean;
  /** Decisions sent and not yet settled, keyed by action id, so their cards show a spinner. */
  actionDecisions: Readonly<Record<string, CopilotActionDecision>>;
  /** Every record this thread has seen an id for, keyed by `toCopilotEntityKey`, so answers may link it. */
  entityTargets: ReadonlyMap<string, CopilotEntityLinkTarget>;
  /** Every evidence key this thread's reads returned, so answers may cite it as a chip. */
  citationTargets: ReadonlyMap<string, CopilotCitationTarget>;
};

/** A linkable record that opens from its own id. */
export type CopilotRecordLinkTarget = {
  kind: Exclude<CopilotEntityKind, CopilotEntityKind.RoleAssessment>;
  id: string;
  roleId: null;
};

/** A linkable role assessment, whose page sits under its role. */
export type CopilotRoleAssessmentLinkTarget = {
  kind: CopilotEntityKind.RoleAssessment;
  id: string;
  roleId: string;
};

// A role assessment is only kept once its role is known, so every target can build
// its page path.
/** A workspace record an answer may link to. */
export type CopilotEntityLinkTarget =
  | CopilotRecordLinkTarget
  | CopilotRoleAssessmentLinkTarget;

/** A cited piece of candidate evidence, which has no page of its own to open. */
export type CopilotEvidenceCitationTarget = {
  kind: Exclude<CopilotCitationKind, CopilotCitationKind.CompanyDocument>;
};

/** A cited company document passage, which opens its document. */
export type CopilotCompanyDocumentCitationTarget = {
  kind: CopilotCitationKind.CompanyDocument;
  documentId: string;
  /** The document's own web address, or null to open its row in settings. */
  documentUri: string | null;
};

/** An evidence key a tool returned, which an answer may cite as a chip. */
export type CopilotCitationTarget =
  | CopilotEvidenceCitationTarget
  | CopilotCompanyDocumentCitationTarget;

/** What an answer's entity and citation links resolve against: the thread's seen records and keys, and their org. */
export type CopilotEntityLinks = {
  orgSlug: string;
  targets: ReadonlyMap<string, CopilotEntityLinkTarget>;
  /** Every evidence key the thread's reads returned, keyed by the key itself. */
  citations: ReadonlyMap<string, CopilotCitationTarget>;
};

/** Build the page path of one record an answer links to. */
export type BuildCopilotEntityHrefInput = {
  orgSlug: string;
  target: CopilotEntityLinkTarget;
};

/** What the copilot socket hook needs to authorize and open its stream. */
export type UseCopilotSocketInput = {
  organizationId: string;
  orgSlug: string;
  /** The thread the server page loaded, or null on a fresh `/copilot`. */
  initialThread: LoadedCopilotThread | null;
};

/** The thread state the copilot socket hook folds, and the actions that drive it. */
export type CopilotSocketHandle = {
  state: CopilotState;
  /** Send a prompt with its pinned focus, creating the thread on the first send. */
  sendMessage: (text: string, focus: CopilotEntity[]) => void;
  /** Abort the in-flight turn; the server persists whatever it had streamed. */
  cancel: () => void;
  /** Reload the thread and open a fresh socket after the hook gave up. */
  reconnect: () => void;
  /** Confirm or dismiss a pending action; every tab learns the outcome from the server. */
  decideAction: (actionId: string, decision: CopilotActionDecision) => void;
};

/** An action card's sentence headline and the line under it. */
export type CopilotActionCardCopy = {
  headline: string;
  /** The record the change lands on, or what it leaves behind; null when the headline says it all. */
  context: string | null;
};

/** One item of a listed value on an action card, and what the change does to it. */
export type CopilotActionListItem = {
  text: string;
  /** A muted aside after the item, like a criterion's priority. */
  note: string | null;
  change: CopilotActionListItemChange;
};

/** One value an action card shows: plain text, a placeholder, a status badge, or a numbered list. */
export type CopilotActionCardValue =
  | {
      kind: CopilotActionCardValueKind.Text;
      text: string;
      /** A muted aside after the text. */
      note: string | null;
    }
  | { kind: CopilotActionCardValueKind.Muted; text: string }
  | { kind: CopilotActionCardValueKind.Status; label: string }
  | { kind: CopilotActionCardValueKind.List; items: CopilotActionListItem[] };

/** One labelled row of an action card: a before-and-after change, or a single value. */
export type CopilotActionCardRow =
  | {
      kind: CopilotActionCardRowKind.Change;
      label: string;
      section: CopilotActionCardSection;
      from: CopilotActionCardValue;
      to: CopilotActionCardValue;
    }
  | {
      kind: CopilotActionCardRowKind.Value;
      label: string;
      section: CopilotActionCardSection;
      value: CopilotActionCardValue;
    };

/** The prose an action card shows in full: a drafted note, a drafted brief, or a brief edit. */
export type CopilotActionCardBlock =
  | { kind: CopilotActionCardBlockKind.Note; body: string }
  | { kind: CopilotActionCardBlockKind.Brief; body: string }
  | { kind: CopilotActionCardBlockKind.BriefDiff; from: string; to: string };

/** Everything an action card shows between its headline and its buttons. */
export type CopilotActionCardBody = {
  layout: CopilotActionCardLayout;
  rows: CopilotActionCardRow[];
  /** Labels of the settings an edit leaves as they are; empty unless it edits settings. */
  unchangedSettings: string[];
  block: CopilotActionCardBlock | null;
  /** Side effects worth reading before confirming, one sentence each. */
  notes: string[];
};

// Only the author can decide or re-ask; a reading manager sees each card's state
// and whose confirmation it is waiting on, never a button.
/** Who is looking at a thread's action cards, and what they may do with them. */
export type CopilotActionViewer =
  | {
      access: CopilotThreadAccess.Author;
      orgSlug: string;
      /** Decisions sent and not yet settled, keyed by action id. */
      actionDecisions: Readonly<Record<string, CopilotActionDecision>>;
      onDecide: (actionId: string, decision: CopilotActionDecision) => void;
      /** Fill the composer with a request to propose the change again. */
      onAskAgain: (preview: CopilotActionPreview) => void;
    }
  | {
      access: CopilotThreadAccess.Reader;
      orgSlug: string;
      /** Null when the author's account is gone. */
      authorName: string | null;
    };

/** One action the copilot reducer folds into `CopilotState`. */
export type CopilotDispatch =
  | {
      kind: CopilotDispatchKind.ThreadLoaded;
      thread: LoadedCopilotThread;
    }
  | {
      kind: CopilotDispatchKind.ConnectionChanged;
      connection: CopilotConnectionStatus;
    }
  | {
      kind: CopilotDispatchKind.ConnectionClosed;
      closure: CopilotConnectionClosure;
    }
  // Optimistic: the recruiter sees their prompt and chips before the socket persists
  // them; `user_accepted` then swaps in the server's row at its real ordinal.
  | {
      kind: CopilotDispatchKind.UserMessageSent;
      text: string;
      focus: CopilotEntity[];
      /** Stamped by the sender, so the reducer stays pure. */
      sentAt: string;
    }
  // Batched per animation frame, so a burst of deltas costs one render, not one each.
  | {
      kind: CopilotDispatchKind.ServerFrames;
      frames: CopilotServerFrame[];
    }
  // The client watchdog fired: a turn went silent with no terminal frame, so the
  // streaming row is failed locally and the recruiter is offered a retry.
  | { kind: CopilotDispatchKind.TurnTimedOut }
  | {
      kind: CopilotDispatchKind.ActionDecisionSent;
      actionId: string;
      decision: CopilotActionDecision;
    };

// /////////////////////////////////////////////
/* Types — tool results */
// /////////////////////////////////////////////

// Counts of everything the other tools can page through, so the model can decide
// whether a listing is worth fetching before it spends a tool turn on one.
/** How many of each record the assessment holds, for `get_assessment_overview`. */
export type CopilotOverviewCounts = {
  commits: number;
  pullRequests: number;
  prompts: number;
  agentSessions: number;
};

/** The curated assessment summary `get_assessment_overview` returns. */
export type CopilotOverview = {
  title: string;
  /** The role assessment version the candidate was sent. */
  version: number;
  status: AssessmentStatus;
  disclosureVersion: number | null;
  candidateName: string;
  dueAt: string | null;
  isOverdue: boolean;
  milestones: AssessmentMilestones;
  metrics: AssessmentMetrics;
  counts: CopilotOverviewCounts;
  /** Null on an assessment without behavioral disclosure. */
  capture: CopilotCaptureOverview | CaptureQueryUnavailable | null;
};

/** How many of each L1 row an assessment's latest session record holds. */
export type CopilotCaptureCounts = {
  sessions: number;
  subagents: number;
  turns: number;
  changesLanded: number;
  changesRejected: number;
  humanActions: number;
  commits: number;
};

/** One input stream a session record was built from. */
export type CopilotCaptureStream = {
  source: CaptureSource;
  provider: AgentProviderKind | null;
  capabilities: CaptureCapability[];
  /** False when events arrived after the record was built. */
  caughtUp: boolean;
};

/** One rule metric frozen into a session record. */
export type CopilotCaptureMetric = {
  name: StoredEnumValue<CaptureMetricName> | null;
  value: number | CaptureAnnotationValue | null;
};

/** Which model labels a session record's view holds. */
export type CopilotCaptureLabels = {
  promptIntent: boolean;
  recordingObservation: boolean;
};

/** The overview's summary of an assessment's latest session record. */
export type CopilotCaptureOverview = {
  kind: CaptureQueryResultKind.Available;
  counts: CopilotCaptureCounts;
  streams: CopilotCaptureStream[];
  metrics: CopilotCaptureMetric[];
  labels: CopilotCaptureLabels;
};

/** One agent session or sub-agent as `list_agent_sessions` returns it. */
export type CopilotCaptureSession = {
  /** `S:<id>`. */
  key: string;
  provider: AgentProviderKind;
  subagentType: string | null;
  /** The turn whose span launched this sub-agent, or null for a top-level session. */
  parentTurnKey: string | null;
  turnCount: number;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  startedAt: string;
  endedAt: string | null;
};

/** What `list_agent_sessions` returns: the session record's sessions and sub-agents. */
export type CopilotAgentSessions = {
  sessions: CopilotCaptureSession[] | CaptureQueryUnavailable;
};

/** One turn as `list_turns` returns it, its prompt previewed in place of the hash. */
export type CopilotTurnListItem = Omit<
  CaptureTurnListItem,
  "promptSha256" | "cursor" | "startedAt" | "endedAt"
> & {
  startedAt: string;
  endedAt: string | null;
  promptPreview: string | null;
};

/** One page of `list_turns`. */
export type CopilotTurnPage = {
  kind: CaptureQueryResultKind.Available;
  turns: CopilotTurnListItem[];
  nextCursor: string | null;
  totalCount: number;
};

/** One file change as `list_changes` returns it, with its turn's prompt previewed. */
export type CopilotChangeListItem = Omit<
  CaptureChangeListItem,
  "promptSha256" | "cursor" | "proposedAt" | "resolvedAt"
> & {
  proposedAt: string | null;
  resolvedAt: string | null;
  promptPreview: string | null;
};

/** One page of `list_changes`. */
export type CopilotChangePage = {
  kind: CaptureQueryResultKind.Available;
  changes: CopilotChangeListItem[];
  nextCursor: string | null;
  totalCount: number;
};

/** One stretch of a session record as `get_window` returns it. */
export type CopilotCaptureWindow = {
  kind: CaptureQueryResultKind.Available;
  /** The UTC date of the first row, since each row's label is a time of day. */
  date: string | null;
  text: string;
  truncated: boolean;
  nextCursor: string | null;
};

/** One counted commit as `list_commits` returns it, keyed by its sha. */
export type CopilotCommit = {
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
export type CopilotCommitPage = {
  commits: CopilotCommit[];
  /** The cursor to pass for the next page, or null at the end. */
  nextCursor: string | null;
  totalCount: number;
};

/** One key `resolve_evidence` was asked about and what it points at. */
export type CopilotEvidenceResolution = {
  key: string;
  found: boolean;
  /** A compact one-line rendering of the underlying item, or null when not found. */
  summary: string | null;
};

/** One `search_activity` hit, keyed so the recruiter can resolve or cite it. */
export type CopilotSearchHit = {
  key: string;
  kind: CopilotSearchHitKind;
  /** Which capture text matched. */
  field: CaptureSearchField;
  at: string;
  /** The matched text, clipped to a short span around nothing in particular. */
  snippet: string;
};

/** The hits `search_activity` returns, newest and most relevant first. */
export type CopilotSearchResults = {
  hits: CopilotSearchHit[];
  /** True when more matched than were returned. */
  truncated: boolean;
};

/** One assessment a role gives out, as `list_roles` names it. */
export type CopilotRoleAssessmentSummary = {
  roleAssessmentId: string;
  title: string;
  status: RoleAssessmentStatus;
};

/** One role as `list_roles` returns it. */
export type CopilotRoleRow = {
  roleId: string;
  name: string;
  category: RoleCategory;
  status: RoleStatus;
  activeCandidateCount: number;
  /** Its draft and active assessments, in the role's order. */
  assessments: CopilotRoleAssessmentSummary[];
  createdAt: string;
};

/** One assessment issued to a role's candidate, as `get_role` lists it. */
export type CopilotRoleCandidateAssessment = {
  assessmentId: string;
  title: string;
  status: AssessmentStatus;
};

/** One candidate a role holds, as `get_role` returns them. */
export type CopilotRoleCandidate = {
  roleCandidateId: string;
  candidateProfileId: string;
  candidateName: string;
  status: RoleCandidateStatus;
  /** Newest first. */
  assessments: CopilotRoleCandidateAssessment[];
  addedAt: string;
};

/** One assessment a role hosts, as `get_role` returns it. */
export type CopilotRoleAssessment = CopilotRoleAssessmentSummary & {
  /** How the role sends it out. */
  settings: RoleAssessmentSettings;
};

/** One role, the assessments it hosts and the candidates it holds, as `get_role` returns it. */
export type CopilotRoleDetail = {
  roleId: string;
  name: string;
  status: RoleStatus;
  /** Active assessments in the role's order, then archived ones that have attempts. */
  assessments: CopilotRoleAssessment[];
  /** Most recently added first. */
  candidates: CopilotRoleCandidate[];
};

/** One line of a role candidate's history, as `get_role_candidate` returns it. */
export type CopilotRoleCandidateTimelineRow = {
  occurredAt: string;
  actorName: string | null;
  text: string;
};

/** One note on a role candidate, with its body clipped. */
export type CopilotRoleCandidateNote = {
  authorName: string | null;
  createdAt: string;
  body: string;
};

/** An assessment on the role candidate that has not reached a terminal status. */
export type CopilotRoleCandidateOpenAssessment = {
  assessmentId: string;
  title: string;
  status: AssessmentStatus;
  dueAt: string | null;
};

/** One role candidate as `get_role_candidate` returns it: a candidate's standing in one role. */
export type CopilotRoleCandidateDetail = {
  roleCandidateId: string;
  roleId: string;
  roleName: string;
  candidateProfileId: string;
  candidateName: string;
  headline: string | null;
  status: RoleCandidateStatus;
  timeline: CopilotRoleCandidateTimelineRow[];
  notes: CopilotRoleCandidateNote[];
  openAssessments: CopilotRoleCandidateOpenAssessment[];
};

/** One role assessment as `list_role_assessments` returns it. */
export type CopilotRoleAssessmentRow = {
  roleAssessmentId: string;
  roleId: string;
  roleName: string;
  title: string;
  kind: AssessmentKind;
  status: RoleAssessmentStatus;
  version: number;
  stackTags: string[];
};

/** One role assessment as `get_role_assessment` returns it, with its body clipped. */
export type CopilotRoleAssessmentDetail = {
  roleAssessmentId: string;
  roleId: string;
  roleName: string;
  title: string;
  status: RoleAssessmentStatus;
  stackTags: string[];
  /** The GitHub template candidates start from, or null for a blank repository. */
  templateRepositoryFullName: string | null;
  version: number;
  /** It has been sent to someone, so a content edit makes a new version. */
  isIssued: boolean;
  /** How the role sends it out. */
  settings: RoleAssessmentSettings;
  body: string;
  bodyTruncated: boolean;
  /** A simulation's scenario as the candidate sees it; the caller and the scoring stay out. Null for code. */
  exercises: CandidateSimulationExercise[] | null;
  /** A code assessment's judged outcomes, in order; empty for a simulation or none set. */
  successCriteria: RoleAssessmentSuccessCriterion[];
  /** A code assessment's grader-only answer key for its task type; null when none is written. */
  codeTaskReference: CodeTaskReference | null;
};

/** A brief body and the find-and-replace edits to apply to it in order. */
export type ApplyBriefBodyEditsInput = {
  body: string;
  edits: BriefBodyEdit[];
};

/** Where a candidate stands in one role, as the candidate tools list it. */
export type CopilotCandidateRole = {
  roleCandidateId: string;
  roleId: string;
  roleName: string;
  status: RoleCandidateStatus;
  /** The status of the role candidate's most recently updated assessment, if any. */
  latestAssessmentStatus: AssessmentStatus | null;
  updatedAt: string;
};

/** An assessment as the candidate tools summarise it. */
export type CopilotCandidateAssessment = {
  assessmentId: string;
  roleCandidateId: string;
  title: string;
  status: AssessmentStatus;
  dueAt: string | null;
  isOverdue: boolean;
  submittedAt: string | null;
};

/** One tracked candidate as `list_candidates` returns it. */
export type CopilotCandidateRow = {
  candidateProfileId: string;
  name: string;
  headline: string | null;
  location: string | null;
  roleCandidates: CopilotCandidateRole[];
  latestAssessment: CopilotCandidateAssessment | null;
};

/** One page of tracked candidates, most recently active first. */
export type CopilotCandidatePage = {
  candidates: CopilotCandidateRow[];
  /** The cursor to pass for the next page, or null at the end. */
  nextCursor: string | null;
  /** Candidates matching the filters, across every page. */
  totalCount: number;
};

/** The newest note on a role candidate, its body clipped. */
export type CopilotCandidateRoleNote = {
  createdAt: string;
  body: string;
};

/** One role candidate as `get_candidate` returns it, with its owner and newest note. */
export type CopilotCandidateRoleDetail = CopilotCandidateRole & {
  ownerName: string | null;
  noteCount: number;
  latestNote: CopilotCandidateRoleNote | null;
};

/** One resume claim and the model's verdict on it, without the reasoning behind it. */
export type CopilotClaimVerification = {
  statement: string;
  verdict: ClaimVerdict;
};

// Verdicts are a model's reading of the candidate's GitHub, so they travel with a
// note saying so; confidence and rationale are left out so none reads as a score.
/** The claim verdicts search reached about a candidate, labelled as model output. */
export type CopilotClaimVerificationSummary = {
  note: string;
  claims: CopilotClaimVerification[];
};

/** One tracked candidate as `get_candidate` returns it. */
export type CopilotCandidateDetail = {
  candidateProfileId: string;
  name: string;
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
  githubLogin: string | null;
  roleCandidates: CopilotCandidateRoleDetail[];
  assessments: CopilotCandidateAssessment[];
  /** Null when they have no active resume; read it with `get_candidate_resume`. */
  resumeFilename: string | null;
  claimVerification: CopilotClaimVerificationSummary;
};

/** One job on a resume, its description clipped. */
export type CopilotResumeExperience = {
  title: string;
  company: string;
  startedOn: string | null;
  endedOn: string | null;
  isCurrent: boolean;
  description: string | null;
};

/** One education entry on a resume. */
export type CopilotResumeEducation = {
  institution: string;
  credential: string | null;
  fieldOfStudy: string | null;
  startedOn: string | null;
  endedOn: string | null;
};

/** One project on a resume, its description clipped. */
export type CopilotResumeProject = {
  name: string;
  description: string | null;
  url: string | null;
};

/** One certification on a resume. */
export type CopilotResumeCertification = {
  name: string;
  issuer: string | null;
  issuedOn: string | null;
};

/** One link on a resume. */
export type CopilotResumeLink = {
  label: string;
  url: string;
};

/** A candidate's parsed resume as `get_candidate_resume` returns it. */
export type CopilotCandidateResume = {
  filename: string;
  summary: string | null;
  experiences: CopilotResumeExperience[];
  education: CopilotResumeEducation[];
  skills: string[];
  projects: CopilotResumeProject[];
  certifications: CopilotResumeCertification[];
  links: CopilotResumeLink[];
  /** True when trailing entries were dropped to keep the result bounded. */
  truncated: boolean;
};

/** One assessment as `list_assessments` returns it. */
export type CopilotAssessmentRow = {
  assessmentId: string;
  roleCandidateId: string;
  candidateName: string;
  title: string;
  status: AssessmentStatus;
  kind: AssessmentKind;
  /** Null for a job simulation, which has no coding environment. */
  environment: AssessmentEnvironment | null;
  dueAt: string | null;
  isOverdue: boolean;
  submittedAt: string | null;
  updatedAt: string;
};

/** The assessments `list_assessments` returns, newest activity first. */
export type CopilotAssessmentList = {
  assessments: CopilotAssessmentRow[];
  /** Assessments matching the filters, before the limit. */
  totalCount: number;
};

/** One subject of a comparison, named so the columns can be read. */
export type CopilotCompareSubject = {
  id: string;
  label: string;
};

/** One subject's value for one field; null with a note when the record cannot say. */
export type CopilotCompareCell = {
  value: string | number | boolean | null;
  note: string | null;
};

/** One fact across every subject, the cells in subject order. */
export type CopilotCompareRow = {
  field: CopilotCompareField;
  label: string;
  cells: CopilotCompareCell[];
};

/** What `compare` returns: the same facts laid side by side, never ranked. */
export type CopilotComparison = {
  kind: CopilotCompareKind;
  subjects: CopilotCompareSubject[];
  rows: CopilotCompareRow[];
};

// What the model reads back from a proposal tool: never the change itself, only
// that it is waiting on the recruiter, so it cannot claim the change is done.
/** The result a proposal tool returns to the model. */
export type CopilotProposalResult = {
  actionId: string;
  status: CopilotActionStatus;
  /** The proposed change as one sentence the model can relay. */
  summary: string;
  /** A standing reminder that nothing has changed until the recruiter confirms. */
  note: string;
};
