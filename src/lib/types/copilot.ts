import type {
  AssessmentBriefStatus,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { CallKind } from "@/lib/enums/calls";
import type { ClaimVerdict } from "@/lib/enums/claims";
import type {
  CopilotActionDecision,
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
} from "@/lib/enums/copilot";
import type { LeadStatus } from "@/lib/enums/leads";
import type { ChangeEvent, KeyboardEvent, SyntheticEvent } from "react";
import type {
  RoleCategory,
  RoleStageKind,
  RoleStatus,
} from "@/lib/enums/roles";
import type {
  AgentMessageRole,
  ReasoningConfidence,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import type {
  CopilotActionPreview,
  CopilotActionView,
  CopilotEntity,
  CopilotMessagePayload,
  CopilotServerFrame,
  CopilotThreadCursor,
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
  environment: AssessmentEnvironment;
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

// Lead is deliberately absent: its label is its candidate's name, so a picker row
// for it would be indistinguishable from the candidate's. Links still pin leads.
/** The entity kinds the composer's @ picker offers. */
export type CopilotMentionKind =
  | CopilotEntityKind.Candidate
  | CopilotEntityKind.Role
  | CopilotEntityKind.Assessment
  | CopilotEntityKind.Brief;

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
};

/** A rendered assistant answer: one model round's prose and reasoning. */
export type CopilotTextMessageView = {
  kind: CopilotMessagePayloadKind.Text;
  ordinal: number;
  status: CopilotMessageStatus;
  text: string;
  /** The model round's thinking; empty on non-reasoning rounds. */
  reasoning: string;
  /** Wall time from the turn's prompt to this round completing; null until it has. */
  durationMs: number | null;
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
};

/** What a turn's collapsed steps line says about its tool calls. */
export type CopilotStepsSummary = {
  /** e.g. "Read 2 assessments · 6 lookups · 4.2s". */
  label: string;
  /** Tool calls that returned an error, shown apart in the destructive tone. */
  failedCount: number;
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
  /** A turn-level failure message, cleared when the next turn starts. */
  error: string | null;
  /** Decisions sent and not yet settled, keyed by action id, so their cards show a spinner. */
  actionDecisions: Readonly<Record<string, CopilotActionDecision>>;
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
    }
  | {
      kind: CopilotDispatchKind.ServerFrame;
      frame: CopilotServerFrame;
    }
  // The client watchdog fired: a turn went silent with no terminal frame, so the
  // streaming row is failed locally and the recruiter is offered a retry.
  | { kind: CopilotDispatchKind.TurnTimedOut; message: string }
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
  counts: CopilotOverviewCounts;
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

/** One prompt as `list_prompts` returns it, keyed by its session event. */
export type CopilotPromptEntry = {
  /** `E:<sessionEventId>`. */
  key: string;
  prompt: WorkbenchPromptView;
};

/** One cursor-paged page of prompts. */
export type CopilotPromptPage = {
  prompts: CopilotPromptEntry[];
  nextCursor: string | null;
  totalCount: number;
};

/** One terminal command as `list_terminal_commands` returns it, keyed by its event. */
export type CopilotTerminalCommand = {
  /** `E:<sessionEventId>`. */
  key: string;
  command: string;
  worktreeName: string | null;
  exitCode: number | null;
  durationMs: number | null;
  occurredAt: string;
};

/** One cursor-paged page of terminal commands. */
export type CopilotTerminalCommandPage = {
  commands: CopilotTerminalCommand[];
  nextCursor: string | null;
  totalCount: number;
};

/** One compacted transcript row as `get_transcript_window` returns it. */
export type CopilotTranscriptRow = {
  /** `M:<agentSessionId>#<ordinal>`. */
  key: string;
  ordinal: number;
  role: AgentMessageRole;
  occurredAt: string;
  /** A single collapsed line; edit bodies and non-error tool output are dropped. */
  text: string;
};

/** A bounded window of one agent session's compacted transcript. */
export type CopilotTranscriptWindow = {
  rows: CopilotTranscriptRow[];
  /** True when the requested span was clamped to the row cap. */
  clampedToLimit: boolean;
};

/** One reasoning node with its evidence rendered as resolvable keys. */
export type CopilotReasoningNode = {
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
export type CopilotReasoningGraph = {
  nodes: CopilotReasoningNode[];
  edges: ReasoningEdge[];
  /** Null when the caller did not ask for the narrative. */
  narrative: string | null;
  openThreads: ReasoningOpenThread[];
  asOf: string;
  isFinal: boolean;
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
  /** The matched text, clipped to a short span around nothing in particular. */
  snippet: string;
};

/** The hits `search_activity` returns, newest and most relevant first. */
export type CopilotSearchResults = {
  hits: CopilotSearchHit[];
};

/** One role as `list_roles` returns it. */
export type CopilotRoleRow = {
  roleId: string;
  name: string;
  category: RoleCategory;
  status: RoleStatus;
  stageCount: number;
  activeLeadCount: number;
  createdAt: string;
};

/** One active lead standing in a stage, as `get_role_pipeline` returns it. */
export type CopilotPipelineLead = {
  leadId: string;
  candidateProfileId: string;
  candidateName: string;
  daysInStage: number;
};

/** One stage of a role in board order, with the active leads standing in it. */
export type CopilotPipelineStage = {
  stageId: string;
  name: string;
  kind: RoleStageKind;
  leads: CopilotPipelineLead[];
};

/** One role's pipeline as `get_role_pipeline` returns it. */
export type CopilotRolePipeline = {
  roleId: string;
  name: string;
  status: RoleStatus;
  stages: CopilotPipelineStage[];
};

/** A stage a lead's role has, so a move can name its target by id. */
export type CopilotLeadStage = {
  stageId: string;
  name: string;
};

/** One line of a lead's history, as `get_lead` returns it. */
export type CopilotLeadTimelineRow = {
  occurredAt: string;
  actorName: string | null;
  text: string;
};

/** One note on a lead, with its body clipped. */
export type CopilotLeadNote = {
  authorName: string | null;
  createdAt: string;
  body: string;
};

/** An assessment on the lead that has not reached a terminal status. */
export type CopilotLeadAssessment = {
  assessmentId: string;
  briefTitle: string;
  status: AssessmentStatus;
  dueAt: string | null;
};

/** One lead as `get_lead` returns it: a candidate's standing in one role. */
export type CopilotLeadDetail = {
  leadId: string;
  roleId: string;
  roleName: string;
  candidateProfileId: string;
  candidateName: string;
  headline: string | null;
  status: LeadStatus;
  currentStage: CopilotLeadStage;
  /** Every stage of the role, in board order. */
  stages: CopilotLeadStage[];
  daysInStage: number;
  timeline: CopilotLeadTimelineRow[];
  notes: CopilotLeadNote[];
  openAssessments: CopilotLeadAssessment[];
};

/** One brief as `list_briefs` returns it. */
export type CopilotBriefRow = {
  briefId: string;
  title: string;
  status: AssessmentBriefStatus;
  format: AssessmentFormat;
  /** Minutes of working time from Start; null for a take-home. */
  timeLimitMinutes: number | null;
  expectedHours: number;
  deadlineDays: number;
  issuedCount: number;
  liveCount: number;
};

/** One brief as `get_brief` returns it, with its body clipped. */
export type CopilotBriefDetail = {
  briefId: string;
  title: string;
  status: AssessmentBriefStatus;
  format: AssessmentFormat;
  /** Minutes of working time from Start; null for a take-home. */
  timeLimitMinutes: number | null;
  expectedHours: number;
  deadlineDays: number;
  body: string;
  bodyTruncated: boolean;
  rubricHeadings: string[];
};

/** Where a candidate stands in one role, as the candidate tools list it. */
export type CopilotCandidateLead = {
  leadId: string;
  roleId: string;
  roleName: string;
  stageName: string;
  /** The stage's 1-based place in its role, read against `stageCount`. */
  stageIndex: number;
  stageCount: number;
  status: LeadStatus;
  updatedAt: string;
};

/** An assessment as the candidate tools summarise it. */
export type CopilotCandidateAssessment = {
  assessmentId: string;
  leadId: string;
  briefTitle: string;
  status: AssessmentStatus;
  dueAt: string | null;
  isOverdue: boolean;
  submittedAt: string | null;
};

/** The next booked call with a candidate. */
export type CopilotCandidateCall = {
  leadId: string;
  kind: CallKind;
  scheduledAt: string;
};

/** One tracked candidate as `list_candidates` returns it. */
export type CopilotCandidateRow = {
  candidateProfileId: string;
  name: string;
  headline: string | null;
  location: string | null;
  leads: CopilotCandidateLead[];
  latestAssessment: CopilotCandidateAssessment | null;
  nextCall: CopilotCandidateCall | null;
};

/** One page of tracked candidates, most recently active first. */
export type CopilotCandidatePage = {
  candidates: CopilotCandidateRow[];
  /** The cursor to pass for the next page, or null at the end. */
  nextCursor: string | null;
  /** Candidates matching the filters, across every page. */
  totalCount: number;
};

/** The newest note on a lead, its body clipped. */
export type CopilotCandidateLeadNote = {
  createdAt: string;
  body: string;
};

/** One lead as `get_candidate` returns it, with its owner and newest note. */
export type CopilotCandidateLeadDetail = CopilotCandidateLead & {
  ownerName: string | null;
  daysInStage: number;
  noteCount: number;
  latestNote: CopilotCandidateLeadNote | null;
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
  leads: CopilotCandidateLeadDetail[];
  assessments: CopilotCandidateAssessment[];
  nextCall: CopilotCandidateCall | null;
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
  leadId: string;
  candidateName: string;
  briefTitle: string;
  status: AssessmentStatus;
  environment: AssessmentEnvironment;
  dueAt: string | null;
  isOverdue: boolean;
  submittedAt: string | null;
  /** Whether any reviewer has scored it yet. */
  hasHumanReview: boolean;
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
