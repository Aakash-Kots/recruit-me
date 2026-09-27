import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import type {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import type { CodeEditStatus } from "@/lib/enums/harness";
import type {
  AgentCredentialStatus,
  AgentHistoryStatus,
  AgentMessageKind,
  AgentMessageRole,
  AgentProviderKind,
  AgentSessionDispatchKind,
  AgentSessionStatus,
  AgentSystemNoteViewKind,
  AgentTurnErrorKind,
  AssessmentSessionEventKind,
  DaemonIpcEventKind,
  DiffLoadStatus,
  DiffRefreshReason,
  DwellMachineInputKind,
  DwellTransitionKind,
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  EditorConflictResolution,
  IdleMachineInputKind,
  IdleTransitionKind,
  PreviewBindScope,
  PreviewPortTransitionKind,
  PromptScoreStatus,
  ReasoningSliceDetail,
  ReasoningSnapshotTrigger,
  ReasoningStepFamily,
  SessionEventSource,
  TelemetrySurface,
  WorkbenchDiffDispatchKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
  TelemetrySendMode,
  TelemetrySendOutcomeKind,
  TerminalClosedReason,
  ToolUseStatus,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDisclosureKind,
  WorkbenchDispatchKind,
  WorkbenchPtyStatus,
  WorkbenchSandboxStatus,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
  WorkbenchToolKind,
  WorkingHabitKind,
  WorkingHabitStatKind,
  WorktreeLifecycle,
  WorktreeStatus,
} from "@/lib/enums/workbench";
import type {
  AgentTranscriptEntry,
  AgentTranscriptEntryInput,
  DaemonIpcEvent,
  DiffFileSummary,
  ListeningPort,
  ReasoningEdge,
  ReasoningGraph,
  ReasoningGraphDelta,
  ReasoningNode,
  ReasoningOpenThread,
  SessionEventInput,
  SessionEventPayload,
  SubagentTypeCounts,
  ToolUseDetail,
  TruncatedText,
  WorkbenchClientFrame,
  WorkbenchServerFrame,
  WorkbenchWorktree,
  WorktreeGitStatus,
  WorktreeSafety,
} from "@/lib/schemas";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import type {
  CaptureConfigChange,
  MidSessionSettingsChange,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What a provider hands back once a sandbox is reachable. */
export type SandboxHandle = {
  providerSandboxId: string;
  /** The public origin of the daemon's forwarded port. */
  daemonUrl: string;
};

/** What a provider needs to create a sandbox and start its daemon. */
export type CreateSandboxInput = {
  assessmentId: string;
  sandboxId: string;
  /** Injected into the daemon process only, never into the sandbox image. */
  envs: Record<string, string>;
  timeoutMs: number;
};

/** What a provider needs to extend a running sandbox's life. */
export type RefreshSandboxTimeoutInput = {
  providerSandboxId: string;
  timeoutMs: number;
};

/** What the shell learns from opening a workbench. */
export type OpenWorkbenchResult = {
  sandboxStatus: WorkbenchSandboxStatus;
  daemonUrl: string | null;
  /** Null unless the sandbox came back running, since only then is there a socket. */
  accessToken: string | null;
  /** Epoch milliseconds, so the value survives the server-action boundary. */
  expiresAt: number | null;
  /** The `{port}` template the browser substitutes to reach a forwarded port; null when unknown. */
  previewOriginTemplate: string | null;
};

/** A freshly minted socket credential for a sandbox that is already running. */
export type WorkbenchAccess = {
  accessToken: string;
  daemonUrl: string;
  expiresAt: number;
  /** The `{port}` template the browser substitutes to reach a forwarded port; null when unknown. */
  previewOriginTemplate: string | null;
};

/** What the provider needs to build the browser's preview origin template. */
export type BuildPortOriginTemplateInput = {
  providerSandboxId: string;
  /** The daemon's forwarded origin, so the template can be drift-checked against it. */
  daemonUrl: string;
};

/** The subset of a live sandbox row the open-plan chooser reads. */
export type LiveSandboxView = {
  status: WorkbenchSandboxStatus;
  providerSandboxId: string | null;
  createdAt: Date;
};

/** What the workbench layout and header render for one assessment. */
export type WorkbenchView = {
  assessmentId: string;
  briefTitle: string;
  status: AssessmentStatus;
  environment: AssessmentEnvironment;
  repository: AssessmentRepositoryView | null;
};

/** The connection slice of the workbench store. */
export type WorkbenchConnection = {
  sandboxStatus: WorkbenchSandboxStatus | null;
  daemonUrl: string | null;
  socketStatus: WorkbenchConnectionStatus;
  /** The close reason the shell surfaces; null whenever the socket is healthy. */
  lastErrorMessage: string | null;
  /** Consecutive failed reconnects, which is also the backoff exponent. */
  reconnectAttempt: number;
};

/** The bootstrap slice of the workbench store. */
export type WorkbenchBootstrapView = {
  stage: WorkbenchBootstrapStage;
  detail: string | null;
};

// The DB shape plus the transient client state the rail renders: `lifecycle` is
// per-sandbox materialization, `git` is the daemon's live status, neither a column.
/** One worktree as the rail renders it. */
export type WorktreeView = WorkbenchWorktree & {
  status: WorktreeStatus;
  lifecycle: WorktreeLifecycle;
  git: WorktreeGitStatus | null;
};

/** The worktree slice of the workbench store. */
export type WorkbenchWorktreesView = {
  worktrees: readonly WorktreeView[];
  /** The worktree every pane is scoped to; null until bootstrap reports one. */
  activeWorktreeId: string | null;
  /** The counter behind each optimistic `pending:<n>` id; never a random value. */
  nextPendingWorktreeIndex: number;
  /** The daemon's advisory uncommitted/unpushed report per worktree; advisory, never blocking. */
  safetyByWorktreeId: Readonly<Record<string, WorktreeSafety>>;
};

/** What `createWorktree` hands back: the row, and the transient base to materialize from. */
export type WorktreeCreateResult = {
  worktree: WorkbenchWorktree;
  /** `origin/<defaultBranch>` or `workbench/<otherSlug>`; used once, never stored. */
  baseRef: string;
};

// Only the daemon can see the working tree, so a blocked delete's counts come
// from its `worktree_remove_blocked` frame, not from anything the browser knows.
/** The uncommitted and unpushed work a delete would lose, as the guard dialog shows it. */
export type WorktreeRemoveBlocked = {
  worktreeId: string;
  dirtyFileCount: number;
  unpushedCommitCount: number;
};

// The rail issues these, but only the driver tab's shell owns the one control
// listener that resolves them, so the frame handler lives beside the senders.
/** The worktree mutations the rail issues and the frame handler that resolves them. */
export type WorktreeCommands = {
  /** Fed every control frame by the shell; drives confirm-materialized, delete, and the guard. */
  handleControlFrame: (frame: WorkbenchServerFrame) => void;
  /** Ask the daemon to remove a worktree, guarding dirty or unpushed work first. */
  remove: (worktreeId: string) => void;
  /** Re-send the remove for the blocked worktree with the guard overridden. */
  confirmForcedRemove: () => void;
  /** Close the guard dialog without deleting. */
  dismissBlocked: () => void;
  /** The blocked delete awaiting confirmation, or null when none is. */
  blockedRemoval: WorktreeRemoveBlocked | null;
};

/** Every transition the workbench store folds through its pure reducers. */
export type WorkbenchDispatch =
  | {
      kind: WorkbenchDispatchKind.SocketConnecting;
      /** 0 for a first connect, then the reconnect count. */
      attempt: number;
    }
  | { kind: WorkbenchDispatchKind.SocketOpened }
  | {
      kind: WorkbenchDispatchKind.SocketClosed;
      code: number;
      reason: string | null;
    }
  | { kind: WorkbenchDispatchKind.ServerFrame; frame: WorkbenchServerFrame }
  | { kind: WorkbenchDispatchKind.WorktreeActivated; worktreeId: string }
  | { kind: WorkbenchDispatchKind.WorktreeCreateRequested; name: string }
  | {
      kind: WorkbenchDispatchKind.WorktreeCreateSucceeded;
      pendingId: string;
      worktree: WorkbenchWorktree;
    }
  | { kind: WorkbenchDispatchKind.WorktreeCreateFailed; pendingId: string }
  | {
      kind: WorkbenchDispatchKind.WorktreeRenamed;
      worktreeId: string;
      name: string;
    }
  | { kind: WorkbenchDispatchKind.WorktreeRemoved; worktreeId: string }
  | { kind: WorkbenchDispatchKind.TerminalOpenSent; worktreeId: string }
  | { kind: WorkbenchDispatchKind.TerminalViewed; worktreeId: string }
  | {
      kind: WorkbenchDispatchKind.TerminalRestartRequested;
      worktreeId: string;
    }
  | { kind: WorkbenchDispatchKind.Tabs; action: WorkbenchTabsDispatch }
  | {
      kind: WorkbenchDispatchKind.EditorBuffers;
      action: EditorBuffersDispatch;
    }
  | { kind: WorkbenchDispatchKind.Diff; action: WorkbenchDiffDispatch };

/** Which panes are open, written by the panes and read by pane toggles. */
export type WorkbenchPaneLayout = {
  isWorktreeRailOpen: boolean;
  isTerminalOpen: boolean;
  isDiffPanelOpen: boolean;
};

/** The preview slice of the workbench store: which servers are up and how to reach them. */
export type WorkbenchPreviewView = {
  /** The daemon's latest full listening set; replaced wholesale on each `ports` frame. */
  ports: readonly ListeningPort[];
  /** The `{port}` origin template from the access mint; null hides the Preview menu. */
  originTemplate: string | null;
};

/** One LISTEN row parsed from `/proc/net/tcp` or `/proc/net/tcp6`. */
export type ProcListeningSocket = {
  port: number;
  /** The decoded local bind address, e.g. `0.0.0.0`, `127.0.0.1`, or `::`. */
  address: string;
  /** The socket inode, matched to a pid's `socket:[<inode>]` fd for attribution. */
  inode: string;
};

/** One port a single scan saw listening, after its address was scoped. */
export type ScannedListeningPort = {
  port: number;
  bindScope: PreviewBindScope;
};

/** What the port reducer remembers about one still-open port between scans. */
export type TrackedListeningPort = {
  bindScope: PreviewBindScope;
  openedAt: number;
  /** Consecutive scans the port has been absent; a close is only reported past the threshold. */
  missedScans: number;
};

/** The port reducer's carried state: every port currently considered up. */
export type ListeningPortsState = {
  tracked: Readonly<Record<number, TrackedListeningPort>>;
};

/** One change the port reducer reports for a scan; attribution rides only `opened`. */
export type ListeningPortTransition =
  | {
      kind: PreviewPortTransitionKind.Opened;
      port: number;
      bindScope: PreviewBindScope;
      openedAt: number;
    }
  | {
      kind: PreviewPortTransitionKind.Closed;
      port: number;
      openMs: number;
    };

/** Input to the pure port reducer; `now` is the daemon clock the scan was taken on. */
export type ReduceListeningPortsInput = {
  state: ListeningPortsState;
  scan: readonly ScannedListeningPort[];
  now: number;
};

/** What the pure port reducer returns: the next state and the transitions this scan caused. */
export type ReduceListeningPortsResult = {
  state: ListeningPortsState;
  transitions: readonly ListeningPortTransition[];
};

/** Input to the preview-origin builder. */
export type ToPreviewOriginInput = {
  template: string;
  port: number;
  /** The daemon proxy port to link instead of the dev port; falls back to the dev port. */
  previewPort: number | null;
};

/** Input to the workbench route helper. */
export type BuildWorkbenchRouteInput = {
  assessmentId: string;
};

/** What minting a workbench access token needs. */
export type MintWorkbenchAccessTokenInput = {
  assessmentId: string;
  sandboxId: string;
  userId: string;
  /** The per-sandbox derived secret, never the root workbench secret. */
  accessSecret: string;
};

/** What verifying a workbench access token needs. */
export type VerifyWorkbenchAccessTokenInput = {
  token: string;
  accessSecret: string;
};

/** A minted access token beside the moment it stops working. */
export type MintedWorkbenchAccessToken = {
  token: string;
  /** Epoch milliseconds, so the browser can refresh before the socket closes. */
  expiresAt: number;
};

/** The sandbox row a daemon bearer token resolves to. */
export type AuthenticatedSandbox = {
  sandboxId: string;
  assessmentId: string;
  providerSandboxId: string | null;
  status: WorkbenchSandboxStatus;
};

// The token is deliberately absent: only findActiveAgentCredentialToken ever
// produces plaintext, and only into a sandbox env, never into a view.
/** A candidate's agent credential as any UI or route may see it. */
export type AgentCredentialView = {
  provider: AgentProviderKind;
  status: AgentCredentialStatus;
  tokenHint: string | null;
  connectedAt: Date;
  lastVerifiedAt: Date | null;
};

// The server-facing projection the actions and loaders return; 06c's chat-render
// shapes are its own, so this one is named for the record it mirrors.
/** One agent session as an action or loader hands it back. */
export type AgentSessionView = {
  id: string;
  worktreeId: string;
  provider: AgentProviderKind;
  providerSessionId: string | null;
  title: string;
  status: AgentSessionStatus;
  turnCount: number;
  inputTokens: number;
  outputTokens: number;
  reportedCostNanoUsd: number;
  lastMessageAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** One transcript row as a transcript page hands it back, newest first. */
export type AgentTranscriptRow = {
  ordinal: number;
  role: AgentMessageRole;
  occurredAt: Date;
  entry: AgentTranscriptEntry;
};

// `nextBeforeOrdinal` is the cursor the next older page passes back as
// `beforeOrdinal`; null once the oldest row is in hand.
/** One page of an agent session's transcript, newest first. */
export type AgentTranscriptPage = {
  entries: AgentTranscriptRow[];
  nextBeforeOrdinal: number | null;
};

/** A note the chat shows between messages rather than as something anyone said. */
export type AgentSystemNoteView =
  | { kind: AgentSystemNoteViewKind.TurnInterrupted }
  | { kind: AgentSystemNoteViewKind.TurnFailed; errorKind: AgentTurnErrorKind }
  | { kind: AgentSystemNoteViewKind.SandboxRecreated }
  | { kind: AgentSystemNoteViewKind.RedactedOnDevice }
  | { kind: AgentSystemNoteViewKind.ContextCompacted; summary: string | null };

// Every arm carries the ordinal it was reserved at, which is what makes a
// replayed frame replace its message instead of appending a second one.
/** One rendered chat message, keyed by a deterministic id. */
export type AgentMessage =
  | {
      kind: AgentMessageKind.UserPrompt;
      id: string;
      ordinal: number;
      text: string;
      /** True between the `prompt` frame and the `prompt_accepted` that rekeys it. */
      isPending: boolean;
    }
  | {
      kind: AgentMessageKind.AgentText;
      id: string;
      ordinal: number;
      markdown: string;
      isStreaming: boolean;
    }
  | {
      kind: AgentMessageKind.ToolUse;
      id: string;
      ordinal: number;
      /** How a `tool_result` finds the card its output belongs to. */
      toolUseId: string;
      toolKind: WorkbenchToolKind;
      detail: ToolUseDetail;
      status: ToolUseStatus;
      /** Truncated by the daemon before the wire; never re-truncated here. */
      output: TruncatedText | null;
      durationMs: number | null;
    }
  | {
      kind: AgentMessageKind.SystemNote;
      id: string;
      ordinal: number;
      note: AgentSystemNoteView;
    };

/** A session's transcript rows, in any order, to fold into rendered messages. */
export type ToAgentMessagesFromTranscriptRowsInput = {
  agentSessionId: string;
  rows: readonly AgentTranscriptRow[];
};

/** The `tool_use` arm of `AgentMessage`, which the tool card is the only reader of. */
export type AgentToolUseMessage = Extract<
  AgentMessage,
  { kind: AgentMessageKind.ToolUse }
>;

// Held in the store rather than in the composer, so switching tabs and coming
// back finds the half-written prompt and its metrics still there.
/** One session's unsent prompt and the two metrics its send reports. */
export type AgentComposerDraft = {
  text: string;
  /** Epoch ms of the first change to an empty draft; null while nothing is typed. */
  composeStartedAt: number | null;
  pastedCharCount: number;
};

/** The last refusal or failure a session saw, as the chat reports it. */
export type AgentSessionError = {
  /** A `WorkbenchErrorCode` for a refused command, or an `AgentTurnErrorKind` for a failed turn. */
  code: string;
  message: string;
};

// Distinct from `AgentSessionView`, which is what the server hands back: this is
// what the chat renders, and it exists for pending sessions the server has never
// heard of.
/** One agent session as the chat renders it, including background ones. */
export type AgentSessionChatView = {
  /** A real session id, or `pending:<n>` until the create action answers. */
  id: string;
  worktreeId: string;
  title: string;
  status: AgentSessionStatus;
  /** How many turns are ahead of this one, or null when it is not queued. */
  queuePosition: number | null;
  isDriver: boolean;
  /** True between sending `interrupt` and the `turn_result` that answers it. */
  isInterrupting: boolean;
  /** Sorted by ordinal; a pending prompt sorts after every accepted one. */
  messages: readonly AgentMessage[];
  oldestLoadedOrdinal: number | null;
  historyStatus: AgentHistoryStatus;
  /** Bumped by a `replay_gap` naming this session; an effect reloads the transcript when it moves. */
  replayGeneration: number;
  turnStartedAt: string | null;
  lastError: AgentSessionError | null;
  /** Set when a turn ends on a tab that is not showing; drives the dot on the tab. */
  hasUnseenActivity: boolean;
  draft: AgentComposerDraft;
};

/** Every agent session on the page, keyed by id, including background ones. */
export type AgentSessionsView = {
  sessions: Readonly<Record<string, AgentSessionChatView>>;
  /** Feeds pending session ids, so the reducer never reaches for randomness. */
  nextPendingSessionIndex: number;
};

/** Every transition the agent sessions store folds through its pure reducer. */
export type AgentSessionDispatch =
  | { kind: AgentSessionDispatchKind.ServerFrame; frame: WorkbenchServerFrame }
  | {
      kind: AgentSessionDispatchKind.SessionsHydrated;
      sessions: readonly AgentSessionView[];
    }
  | { kind: AgentSessionDispatchKind.SessionCreated; worktreeId: string }
  | {
      kind: AgentSessionDispatchKind.SessionRekeyed;
      pendingSessionId: string;
      session: AgentSessionView;
    }
  | { kind: AgentSessionDispatchKind.SessionDiscarded; agentSessionId: string }
  | { kind: AgentSessionDispatchKind.SessionViewed; agentSessionId: string }
  | {
      kind: AgentSessionDispatchKind.PromptSent;
      agentSessionId: string;
      /** Minted by the socket hook; `prompt_accepted` carries it back. */
      requestId: string;
      text: string;
    }
  | { kind: AgentSessionDispatchKind.InterruptSent; agentSessionId: string }
  | {
      kind: AgentSessionDispatchKind.DraftChanged;
      agentSessionId: string;
      text: string;
      /** Epoch ms, passed in so the reducer stays pure. */
      at: number;
    }
  | {
      kind: AgentSessionDispatchKind.DraftPasted;
      agentSessionId: string;
      charCount: number;
    }
  | { kind: AgentSessionDispatchKind.HistoryRequested; agentSessionId: string }
  | {
      kind: AgentSessionDispatchKind.HistoryLoaded;
      agentSessionId: string;
      page: AgentTranscriptPage;
    }
  | { kind: AgentSessionDispatchKind.HistoryFailed; agentSessionId: string };

// Exactly one transcript rides the RSC payload: twenty of them would be
// megabytes, and a background tab loads its own the first time it is shown.
/** The one agent session whose newest page the page loader shipped. */
export type InitialAgentTranscript = {
  agentSessionId: string;
  page: AgentTranscriptPage;
};

/** One tab in a worktree's tab strip. */
export type WorkbenchTab =
  | { kind: WorkbenchTabKind.AgentSession; id: string; agentSessionId: string }
  | { kind: WorkbenchTabKind.File; id: string; path: string };

/** The tab slice of the workbench store, keyed by worktree id. */
export type WorkbenchTabsView = {
  tabsByWorktreeId: Readonly<Record<string, readonly WorkbenchTab[]>>;
  activeTabIdByWorktreeId: Readonly<Record<string, string | null>>;
};

/** Every transition the tab slice folds; wrapped in a `WorkbenchDispatch`. */
export type WorkbenchTabsDispatch =
  | {
      kind: WorkbenchTabsDispatchKind.Opened;
      worktreeId: string;
      agentSessionId: string;
    }
  | {
      kind: WorkbenchTabsDispatchKind.Activated;
      worktreeId: string;
      tabId: string;
    }
  | {
      kind: WorkbenchTabsDispatchKind.Closed;
      worktreeId: string;
      tabId: string;
    }
  | {
      kind: WorkbenchTabsDispatchKind.Rekeyed;
      worktreeId: string;
      pendingSessionId: string;
      agentSessionId: string;
    }
  | {
      kind: WorkbenchTabsDispatchKind.Hydrated;
      sessions: readonly AgentSessionView[];
    }
  | {
      kind: WorkbenchTabsDispatchKind.FileOpened;
      worktreeId: string;
      path: string;
    };

// Held when a save-time FS_WRITE_CONFLICT or an on-disk change to a dirty buffer
// races the candidate; `theirs` is what the daemon read back off disk.
/** The other side of a buffer conflict the candidate must resolve. */
export type EditorBufferConflict = {
  theirsContent: string;
  theirsHash: string;
  theirsMtimeMs: number;
};

/** One open file's editable state; content is the live view, savedContent the disk truth. */
export type EditorBufferView = {
  worktreeId: string;
  path: string;
  loadStatus: EditorBufferLoadStatus;
  /** What the view shows; diverges from savedContent while dirty. */
  content: string;
  /** The last content confirmed on disk, which a save advances. */
  savedContent: string;
  /** The hash a write_file must still match, or the write is a conflict. */
  baseHash: string;
  mtimeMs: number;
  /** content !== savedContent, kept by the reducer so the tab dot needs no recompute. */
  isDirty: boolean;
  isSaving: boolean;
  /** Set by FS_WRITE_CONFLICT or an external change to a dirty buffer; null otherwise. */
  conflict: EditorBufferConflict | null;
  /** Null while the language is unknown or still loading. */
  languageName: string | null;
  /** The message a failed load surfaces; null unless loadStatus is error. */
  errorMessage: string | null;
};

/** The editor-buffers slice of the workbench store, keyed by `${worktreeId}:${path}`. */
export type EditorBuffersView = Readonly<Record<string, EditorBufferView>>;

/** What identifies one open buffer: its worktree and its path within it. */
export type EditorBufferKeyInput = {
  worktreeId: string;
  path: string;
};

/** Every transition the editor-buffers slice folds; wrapped in a `WorkbenchDispatch`. */
export type EditorBuffersDispatch =
  | { kind: EditorBuffersDispatchKind.Opened; worktreeId: string; path: string }
  | {
      kind: EditorBuffersDispatchKind.Loaded;
      worktreeId: string;
      path: string;
      content: string;
      contentHash: string;
      mtimeMs: number;
      languageName: string | null;
    }
  | {
      kind: EditorBuffersDispatchKind.LoadFailed;
      worktreeId: string;
      path: string;
      message: string;
    }
  | {
      kind: EditorBuffersDispatchKind.Edited;
      worktreeId: string;
      path: string;
      content: string;
    }
  | {
      kind: EditorBuffersDispatchKind.SaveStarted;
      worktreeId: string;
      path: string;
    }
  | {
      kind: EditorBuffersDispatchKind.Saved;
      worktreeId: string;
      path: string;
      contentHash: string;
      mtimeMs: number;
    }
  | {
      kind: EditorBuffersDispatchKind.SaveConflicted;
      worktreeId: string;
      path: string;
      theirsContent: string;
      theirsHash: string;
      theirsMtimeMs: number;
    }
  | {
      kind: EditorBuffersDispatchKind.ExternalChanged;
      worktreeId: string;
      path: string;
      theirsContent: string;
      theirsHash: string;
      theirsMtimeMs: number;
    }
  | {
      kind: EditorBuffersDispatchKind.ConflictResolved;
      worktreeId: string;
      path: string;
      resolution: EditorConflictResolution;
    }
  | {
      kind: EditorBuffersDispatchKind.Closed;
      worktreeId: string;
      path: string;
    };

/** One diff file's baseline-vs-current pair, lazily filled on selection. */
export type DiffFilePair = {
  baselineContent: string;
  currentContent: string;
  isBinary: boolean;
  loadStatus: DiffLoadStatus;
};

/** What made the diff panel recompute, stamped with when the refresh was asked for. */
export type DiffRefreshMark = {
  reason: DiffRefreshReason;
  at: number;
};

/** One worktree's diff panel state. */
export type WorktreeDiffState = {
  status: DiffLoadStatus;
  baselineSha: string | null;
  files: readonly DiffFileSummary[];
  /** Preserved across a refresh when the file survives, so a reorder never jumps the view. */
  selectedPath: string | null;
  lastRefresh: DiffRefreshMark | null;
  isRefreshPending: boolean;
  /** The lazy per-file pair cache, keyed by path. */
  fileContentByPath: Readonly<Record<string, DiffFilePair>>;
};

/** The diff slice of the workbench store; 08 owns it. */
export type WorkbenchDiffView = {
  byWorktreeId: Readonly<Record<string, WorktreeDiffState>>;
  /** The quick-open index per worktree, refreshed on files_changed. */
  paths: Readonly<Record<string, readonly string[]>>;
};

/** Every transition the diff slice folds; wrapped in a `WorkbenchDispatch`. */
export type WorkbenchDiffDispatch =
  | {
      kind: WorkbenchDiffDispatchKind.RefreshRequested;
      worktreeId: string;
      reason: DiffRefreshReason;
      at: number;
    }
  | {
      kind: WorkbenchDiffDispatchKind.SummaryLoaded;
      worktreeId: string;
      baselineSha: string | null;
      files: readonly DiffFileSummary[];
    }
  | { kind: WorkbenchDiffDispatchKind.SummaryFailed; worktreeId: string }
  | {
      kind: WorkbenchDiffDispatchKind.FileSelected;
      worktreeId: string;
      path: string;
    }
  | {
      kind: WorkbenchDiffDispatchKind.FilePairLoading;
      worktreeId: string;
      path: string;
    }
  | {
      kind: WorkbenchDiffDispatchKind.FilePairLoaded;
      worktreeId: string;
      path: string;
      baselineContent: string;
      currentContent: string;
      isBinary: boolean;
    }
  | {
      kind: WorkbenchDiffDispatchKind.FilePairFailed;
      worktreeId: string;
      path: string;
    }
  | {
      kind: WorkbenchDiffDispatchKind.PathsListed;
      worktreeId: string;
      paths: readonly string[];
    };

// A crossing the dwell hook feeds the telemetry emitter; `startedAfter` rides the
// Ended crossing so a panel review can be attributed to the refresh it followed.
/** What the dwell machine remembers about the current segment; times are epoch ms. */
export type DwellMachineState = {
  /** When the current attention segment began, or null while inattentive. */
  attendingSince: number | null;
};

/** One thing the dwell machine is told, stamped with when it happened. */
export type DwellMachineInput =
  | { kind: DwellMachineInputKind.AttentionGained; at: number }
  | { kind: DwellMachineInputKind.AttentionLost; at: number }
  | { kind: DwellMachineInputKind.Stopped; at: number }
  | { kind: DwellMachineInputKind.Tick; at: number };

/** A dwell segment that opened or closed, stamped with when it truly happened. */
export type DwellTransition =
  | { kind: DwellTransitionKind.Started; at: number }
  | { kind: DwellTransitionKind.Ended; at: number; dwellMs: number };

/** One dwell machine step: the next state, and the crossing it made, if any. */
export type DwellMachineStep = {
  state: DwellMachineState;
  transition: DwellTransition | null;
};

/** What the dwell hook needs to run one surface's segment machine. */
export type UseDwellTelemetryInput = {
  surface: TelemetrySurface;
  /** The worktree the segment is attributed to; null pauses the machine. */
  worktreeId: string | null;
  /** A hard stop when the pane is closed or the file selection moves off. */
  isOpen: boolean;
  /** The refresh a panel segment followed, read onto the Ended event; null for per-file dwell. */
  lastRefresh: DiffRefreshMark | null;
  /** The path a per-file segment belongs to; null for the panel-level segment. */
  path: string | null;
};

/** The git identity commits made inside the sandbox are authored under. */
export type GitCommitIdentity = {
  name: string;
  email: string;
};

/** One multiplexed stream, named by its channel and the id that parameterises it. */
export type WorkbenchChannelRef = {
  channel: WorkbenchChannel;
  /** Null for `control`, the one channel with a single instance. */
  channelId: string | null;
};

/** One channel's replay buffer: its recent frames and the seq the next one takes. */
export type WorkbenchRingBufferState = {
  frames: readonly WorkbenchServerFrame[];
  nextSeq: number;
};

/** What a reconnecting client gets back for the channel it re-attached to. */
export type WorkbenchFramesSince = {
  frames: readonly WorkbenchServerFrame[];
  /** True when `lastSeq` predates the buffer, so durable state must be refetched. */
  hasGap: boolean;
};

/** One worktree's PTY as the browser renders it; the bytes live in xterm, never here. */
export type WorkbenchPtyView = {
  worktreeId: string;
  status: WorkbenchPtyStatus;
  exitCode: number | null;
  signal: string | null;
  closedReason: TerminalClosedReason | null;
  /** One bit standing in for a byte stream: drives the dot on the header toggle. */
  hasUnseenOutput: boolean;
  /** Bumped by a `replay_gap` naming this PTY; the drawer clears xterm when it moves. */
  replayGeneration: number;
};

/** The terminal slice of the workbench store, keyed by worktree id. */
export type WorkbenchTerminalView = {
  ptys: Readonly<Record<string, WorkbenchPtyView>>;
};

/** One channel a page renders: re-attached on every connect, and where its frames land. */
export type WorkbenchChannelSubscription = {
  channelRef: WorkbenchChannelRef;
  /** Whether the first attach claims the driver seat; only the agent channel ever does. */
  claimDriver: boolean;
  /** Every frame on the channel, ahead of the store dispatch; omitted when the store is the only reader. */
  onFrame?: (frame: WorkbenchServerFrame) => void;
};

// The claim is remembered rather than re-asserted by the caller, so a reconnect
// re-attaches as the driver it already was instead of quietly demoting itself.
/** One registered channel and whether its attaches claim the driver seat. */
export type WorkbenchChannelAttachment = {
  channelRef: WorkbenchChannelRef;
  claimDriver: boolean;
};

// Both members outlive every reconnect, which is what lets a terminal hold one
// subscription across sockets it never sees being replaced.
/** The write half of the workbench socket, handed down to whatever sends frames. */
export type WorkbenchSocketHandle = {
  /** Dropped while the socket is down; the re-`attach` on reconnect is what makes that safe. */
  send: (frame: WorkbenchClientFrame) => void;
  /** Register a channel and attach it now; the returned callback unregisters it. */
  subscribeChannel: (subscription: WorkbenchChannelSubscription) => () => void;
  /** Re-attach a registered channel, changing whether it claims the driver seat. */
  attachChannel: (attachment: WorkbenchChannelAttachment) => void;
};

/** Open a file into a writable buffer, or focus it if already open. */
export type WorkbenchFsOpenFileInput = {
  worktreeId: string;
  path: string;
};

/** Write the buffer's current content back to disk under optimistic concurrency. */
export type WorkbenchFsSaveFileInput = {
  worktreeId: string;
  path: string;
};

/** Recompute the diff summary, attributing the segment that follows to a reason. */
export type WorkbenchFsRefreshDiffInput = {
  worktreeId: string;
  reason: DiffRefreshReason;
};

/** Load one changed file's baseline and current sides for the merge view. */
export type WorkbenchFsLoadFilePairInput = {
  worktreeId: string;
  path: string;
  /** The ref the left side reads from; null falls back to the repo's first commit. */
  baselineSha: string | null;
};

// The fs channel is request/response, so the hook that owns it correlates every
// reply by `requestId` and turns it into a store dispatch the panes read.
/** The fs half of the workbench: file I/O and diff, dispatched into the store. */
export type WorkbenchFsHandle = {
  /** Forwarded by the shell so fs error frames on `control` reject their request. */
  handleControlFrame: (frame: WorkbenchServerFrame) => void;
  openFile: (input: WorkbenchFsOpenFileInput) => void;
  saveFile: (input: WorkbenchFsSaveFileInput) => void;
  refreshDiff: (input: WorkbenchFsRefreshDiffInput) => void;
  loadFilePair: (input: WorkbenchFsLoadFilePairInput) => void;
  /** Refresh the quick-open index for the worktree. */
  listFiles: (worktreeId: string) => void;
};

/** One PTY's unsent output and how much of it was dropped to stay bounded. */
export type TerminalOutputBuffer = {
  pending: string;
  droppedChars: number;
};

/** One frame's worth of output taken off a buffer, beside what is left behind. */
export type TerminalOutputTake = {
  data: string;
  /** Reported once, so the take that carries it also clears it. */
  droppedChars: number;
  rest: TerminalOutputBuffer;
};

/** What building a PTY's environment needs; `processEnv` is passed in to stay pure. */
export type BuildTerminalShellEnvInput = {
  worktreeId: string;
  processEnv: Readonly<Record<string, string | undefined>>;
};

/** What building the agent subprocess's environment needs; `processEnv` is passed in to stay pure. */
export type BuildAgentEnvInput = {
  /** 05's in-memory Claude token, injected as `CLAUDE_CODE_OAUTH_TOKEN`; never logged. */
  credentialToken: string;
  processEnv: Readonly<Record<string, string | undefined>>;
};

// Everything here is unserialisable and none of it survives a React unmount, so
// it is held in a ref outside the store rather than beside the PTY's status.
/** One live xterm and the detached host element that keeps its buffer across mounts. */
export type WorkbenchTerminalSession = {
  /** Null until the first non-zero layout box, because `open` needs a measurable parent. */
  terminal: Terminal | null;
  fitAddon: FitAddon | null;
  /** Created once and moved between mount points with `appendChild`; never re-created. */
  hostElement: HTMLDivElement;
  /** Drops this PTY's socket subscription; called only on disposal. */
  unsubscribe: (() => void) | null;
};

// Distributive, so each kind keeps its own payload: a plain Omit over the union
// would collapse `payload` to the union of every kind's.
type OmitSessionEventEnvelope<Event> = Event extends unknown
  ? Omit<Event, "clientEventId" | "occurredAt">
  : never;

/** A session event before its emitter stamps the id and time; `kind` still fixes `payload`. */
export type SessionEventDraft = OmitSessionEventEnvelope<SessionEventInput>;

// Distributive for the same reason as the envelope omit above.
type PickSessionEventFact<Event extends SessionEventInput> =
  Event extends unknown ? Pick<Event, "kind" | "payload"> : never;

/** A sandbox transition the server records about itself: a kind paired with its payload. */
export type ServerSessionEventFact = PickSessionEventFact<
  Extract<
    SessionEventInput,
    {
      kind:
        | AssessmentSessionEventKind.SandboxCreated
        | AssessmentSessionEventKind.SandboxResumed
        | AssessmentSessionEventKind.SandboxPaused
        | AssessmentSessionEventKind.SandboxTerminated;
    }
  >
>;

/** A draft beside the moment it describes, for events that did not happen just now. */
export type TimedSessionEventDraft = {
  draft: SessionEventDraft;
  occurredAt: Date;
};

/** What one telemetry batch did to the event table; counts only. */
export type SessionEventIngestResult = {
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
};

// The browser join is a candidate's authorization; the daemon and harness both
// name an assessment their bearer token already proved. The harness arm is built
// only from an AuthenticatedHarness, which already proved the environment and window.
/** The authenticated origin of a telemetry batch, tagged by its event source. */
export type SessionEventEmitter =
  | { source: SessionEventSource.Browser; userId: string; assessmentId: string }
  | { source: SessionEventSource.Daemon; sandboxId: string; assessmentId: string }
  | {
      source: SessionEventSource.Harness;
      assessmentId: string;
      acceptedAt: Date | null;
    };

/** Session and worktree ids this transaction already proved belong to the assessment. */
export type ResolvedEventRefs = {
  agentSessionIds: ReadonlySet<string>;
  worktreeIds: ReadonlySet<string>;
};

/** A session row the caller holds under its lock, and its max ordinal before this write. */
export type TranscriptSessionState = {
  status: string;
  title: string;
  /** Null when the session had no transcript rows yet. */
  priorMaxOrdinal: number | null;
};

/** The events of a batch that parsed, beside how many did not. */
export type PartitionedSessionEvents = {
  events: SessionEventInput[];
  rejectedCount: number;
};

/** One event's emitter-clock time and the server-clock facts that correct it. */
export type CorrectEventOccurredAtInput = {
  occurredAt: Date;
  sentAt: Date;
  receivedAt: Date;
  /** Nothing in a session legitimately happened before the candidate accepted. */
  acceptedAt: Date;
};

/** What decides whether an assessment still takes telemetry. */
export type IsTelemetryIngestOpenInput = {
  status: AssessmentStatus;
  submittedAt: Date | null;
  closedAt: Date | null;
  receivedAt: Date;
};

/** The HTTP answer a telemetry edge gave, as a transport reads it. */
export type TelemetryResponse = {
  status: number;
  /** The raw `Retry-After` header, if the edge sent one. */
  retryAfter: string | null;
};

/** What a queue does with a batch once its edge has answered. */
export type TelemetrySendOutcome =
  | { kind: TelemetrySendOutcomeKind.Accepted }
  | { kind: TelemetrySendOutcomeKind.Retry; retryAfterMs: number | null }
  | { kind: TelemetrySendOutcomeKind.Drop }
  | { kind: TelemetrySendOutcomeKind.Stop };

/** The bounds one telemetry queue batches and buffers under. */
export type TelemetryQueueConfig = {
  flushEventCount: number;
  flushIntervalMs: number;
  maxEvents: number;
  maxBatchEvents: number;
  /** The byte budget of keepalive and beacon sends; null where the edge has no such cap. */
  beaconMaxBytes: number | null;
};

// The transcript rides the same request as the behavioral events (daemon only);
// a browser queue never enqueues one, so its transcript is always empty.
/** One request's worth of events, identified so a late answer can be matched to it. */
export type TelemetryQueueBatch = {
  batchId: string;
  mode: TelemetrySendMode;
  events: SessionEventInput[];
  transcript: AgentTranscriptEntryInput[];
};

/** Everything a telemetry queue holds between sends. */
export type TelemetryQueueState = {
  pending: SessionEventInput[];
  // Durable transcript rows waiting for the next send; only the daemon fills it.
  pendingTranscript: AgentTranscriptEntryInput[];
  // Set when a turn_result row was enqueued: force the next batch out so a
  // finished turn's rows land without waiting for the event flush interval.
  pendingTranscriptFlush: boolean;
  inFlight: TelemetryQueueBatch | null;
  retryAttempt: number;
  nextAttemptAt: number | null;
  oldestPendingAt: number | null;
  /** Feeds batch ids, so the reducer never reaches for randomness. */
  nextBatchNumber: number;
  /** Set by a 401: the edge will never take this emitter's events again. */
  stopped: boolean;
};

/** Every transition a telemetry queue folds; times are epoch milliseconds. */
export type TelemetryQueueAction =
  | {
      kind: TelemetryQueueActionKind.Enqueued;
      event: SessionEventInput;
      at: number;
    }
  | {
      kind: TelemetryQueueActionKind.TranscriptEnqueued;
      entry: AgentTranscriptEntryInput;
      /** True for a turn_result row, which flushes the batch immediately. */
      flush: boolean;
      at: number;
    }
  | { kind: TelemetryQueueActionKind.Ticked; at: number }
  | {
      kind: TelemetryQueueActionKind.SendSettled;
      batchId: string;
      outcome: TelemetrySendOutcome;
      at: number;
      /** A random number in [0, 1), drawn by the caller so the reducer stays pure. */
      jitter: number;
    }
  | {
      kind: TelemetryQueueActionKind.FlushRequested;
      mode: TelemetrySendMode.Normal | TelemetrySendMode.Keepalive;
    }
  | { kind: TelemetryQueueActionKind.PageUnloading };

/** A side effect the queue reducer asks its shell to perform. */
export type TelemetryQueueEffect =
  | { kind: TelemetryQueueEffectKind.Send; batch: TelemetryQueueBatch }
  | {
      kind: TelemetryQueueEffectKind.SendChunks;
      batches: TelemetryQueueBatch[];
    };

/** One reducer step: the next state, what to send, and how many events it gave up on. */
export type TelemetryQueueStep = {
  state: TelemetryQueueState;
  effect: TelemetryQueueEffect | null;
  droppedCount: number;
};

// A transport that throws is read as a network failure and retried, so neither
// edge's transport has to catch its own fetch.
/** Sends one batch to an edge and reports what the edge said. */
export type TelemetryTransport = (
  batch: TelemetryQueueBatch,
) => Promise<TelemetrySendOutcome>;

/** What building a telemetry queue needs. */
export type CreateTelemetryQueueInput = {
  config: TelemetryQueueConfig;
  transport: TelemetryTransport;
  /** Told whenever events are given up on, so the emitter can say so. */
  onDropped: (droppedCount: number) => void;
};

// The token is scrubbed from what the browser sees, but the reader holds the
// raw value long enough to escrow it: the one place plaintext exists off-DB.
/** A scanner over a PTY stream: redacts secrets for broadcast, captures the agent token. */
export type RedactingPtyReader = {
  /** Feed a chunk; returns the part safe to broadcast, secrets redacted and any straddling token held back. */
  push: (chunk: string) => string;
  /** Emit whatever was held back once the stream ends, redacted. */
  flush: () => string;
  /** The full OAuth token seen so far, or null if none has appeared. */
  capturedToken: () => string | null;
};

/** A running telemetry queue: events go in, batches go out on their own. */
export type TelemetryQueue = {
  /** Stamp a draft's id and time and queue it; `occurredAt` defaults to now. */
  track: (draft: SessionEventDraft, occurredAt?: Date) => void;
  /** Queue one durable transcript row to ride the next batch; a turn_result flushes at once. */
  trackTranscript: (entry: AgentTranscriptEntryInput) => void;
  /** Send everything queued, batch by batch, until the edge stops accepting. */
  drain: () => Promise<void>;
  /** Send what is queued on a request that outlives the page, as it is hidden. */
  flushKeepalive: () => void;
  /** Hand everything queued to beacons, since the page will not see an answer. */
  unload: () => void;
  /** Stop the timers; an answer already in flight is still folded. */
  dispose: () => void;
};

// Named rather than inlined at the context: the provider, the hook and every
// pane that tracks an event all have to agree on one signature.
/** The telemetry queue's `track`, as the workbench provider hands it down. */
export type TrackWorkbenchEvent = TelemetryQueue["track"];

/** What the browser's idle machine remembers; times are epoch milliseconds. */
export type IdleMachineState = {
  lastInputAt: number;
  /** When the current idle stretch began, or null while the candidate is active. */
  idleSince: number | null;
};

/** One thing the idle machine is told, stamped with when it happened. */
export type IdleMachineInput =
  | { kind: IdleMachineInputKind.Input; at: number }
  | { kind: IdleMachineInputKind.BecameVisible; at: number }
  | { kind: IdleMachineInputKind.Tick; at: number };

/** A crossing of the idle threshold, stamped with when it truly happened. */
export type IdleTransition =
  | { kind: IdleTransitionKind.Started; at: number; thresholdMs: number }
  | { kind: IdleTransitionKind.Ended; at: number; idleMs: number };

/** One idle machine step: the next state, and the crossing it made, if any. */
export type IdleMachineStep = {
  state: IdleMachineState;
  transition: IdleTransition | null;
};

/** Which slice of an assessment's session events the business event log shows. */
export type SessionEventLogFilter = {
  source: SessionEventSource | null;
  kind: AssessmentSessionEventKind | null;
};

/** How many of an assessment's session events one source and kind account for. */
export type SessionEventKindCount = {
  source: SessionEventSource;
  kind: AssessmentSessionEventKind;
  count: number;
};

/** The two columns of a stored event that say which source reported what. */
export type EventSourceRow = {
  source: string;
  kind: string;
};

/** What a telemetry write accepted, to decide whether it needs the 09b prompt write. */
export type ShouldRecordWorkbenchPromptsInput = {
  acceptedCount: number;
  events: readonly SessionEventInput[];
};

/** Which sources reported at all, and which reported a heartbeat. */
export type EventSourcePresence = {
  presentSources: SessionEventSource[];
  heartbeatSources: SessionEventSource[];
};

/** One stored session event as the business event log renders it. */
export type SessionEventView = {
  id: string;
  /** Its place among the events the filter matches, oldest first, so numbers survive paging. */
  sequence: number;
  kind: AssessmentSessionEventKind;
  source: SessionEventSource;
  occurredAt: Date;
  receivedAt: Date;
  /** Null for events outside any worktree, and for worktrees since deleted. */
  worktreeName: string | null;
  payload: SessionEventPayload;
};

/** One page of an assessment's session events, beside how every event splits. */
export type BusinessSessionEventLog = {
  events: SessionEventView[];
  /** Over every event of the assessment, whatever the filter. */
  counts: SessionEventKindCount[];
  totalCount: number;
  matchingCount: number;
  /** Clamped into range, so it may differ from the page asked for. */
  page: number;
  pageCount: number;
};

/** One payload field as the business event log prints it. */
export type SessionEventPayloadEntry = {
  key: string;
  value: string;
};

/** A terminal command as the shell hook reported it. */
export type DaemonTerminalCommandIpcEvent = Extract<
  DaemonIpcEvent,
  { kind: DaemonIpcEventKind.TerminalCommand }
>;

/** A remote-tracking ref move as the git hook reported it. */
export type DaemonBranchPushedIpcEvent = Extract<
  DaemonIpcEvent,
  { kind: DaemonIpcEventKind.BranchPushed }
>;

/** What the reflog says about the remote-tracking ref a push moved. */
export type PushReflogEntry = {
  /** Where the remote branch was before this push; null for a new branch. */
  previousRemoteSha: string | null;
};

/** What reading a remote-tracking ref's reflog for one move needs. */
export type ReadPushReflogEntryInput = {
  /** `git reflog show --format=%H%x00%gs` output, newest first. */
  reflog: string;
  newSha: string;
};

/** Everything a confirmed push needs to become a `branch_pushed` draft. */
export type ToBranchPushDraftInput = {
  branch: string;
  headSha: string;
  previousRemoteSha: string | null;
  /** `git rev-list` output, newest first, fetched one past the cap to detect truncation. */
  pushedShas: string[];
  worktrees: readonly WorkbenchWorktree[];
};

// /////////////////////////////////////////////
/* Metrics rollup types */
// /////////////////////////////////////////////

// A plain Omit over a discriminated union collapses per-kind payload narrowing,
// so the transform is distributed across each member to preserve it.
type WithStoredTiming<T> = T extends unknown
  ? Omit<T, "occurredAt" | "clientEventId"> & {
      occurredAt: Date;
      receivedAt: Date;
    }
  : never;

// The persisted form of one session event: the emitter envelope replaced by the
// server-clock times, with per-kind payload narrowing intact for the rollup.
/** One stored session event as the rollup reads it back, timed by the server clock. */
export type StoredSessionEvent = WithStoredTiming<SessionEventInput>;

// Only the score matters to the rollup; the prompt's text and identity do not.
/** One scored prompt as the rollup averages it. */
export type ScoredPromptInput = {
  qualityScore: number | null;
};

/** How many ledger edits across the assessment ended in one status. */
export type CodeEditStatusCount = {
  status: CodeEditStatus;
  count: number;
};

// The stored payload column is the whole union; a query filtered by kind narrows
// it once at the boundary with these instead of re-deriving the member per file.
/** The payload of a prompt_submitted event. */
export type PromptSubmittedPayload = Extract<
  SessionEventInput,
  { kind: AssessmentSessionEventKind.PromptSubmitted }
>["payload"];

/** The payload of a terminal_command_executed event. */
export type TerminalCommandExecutedPayload = Extract<
  SessionEventInput,
  { kind: AssessmentSessionEventKind.TerminalCommandExecuted }
>["payload"];

/** The payload of an agent_config_changed event. */
export type AgentConfigChangedPayload = Extract<
  SessionEventInput,
  { kind: AssessmentSessionEventKind.AgentConfigChanged }
>["payload"];

/** The four advisory dimensions the prompt judge scores, 1..5 each. */
export type PromptQualityDimensions = {
  specificity: number;
  context: number;
  decomposition: number;
  verification: number;
};

/** One of the four prompt-quality dimensions, named by its key. */
export type PromptQualityDimensionKey = keyof PromptQualityDimensions;

/** Each dimension's mean over an assessment's scored prompts, and the lowest of them. */
export type PromptQualityDimensionMeans = {
  means: PromptQualityDimensions;
  weakest: PromptQualityDimensionKey;
  scoredCount: number;
};

/** The events a prompt's timing gaps are measured against, all in one agent session. */
export type ComputePromptGapsInput = {
  promptOccurredAt: Date;
  /** Every prompt_submitted in the session, any order. */
  promptOccurredAts: readonly Date[];
  /** Every agent_turn_completed in the session, any order. */
  turnCompletedAts: readonly Date[];
};

/** How long the candidate waited before this prompt, or null with nothing to wait on. */
export type PromptGaps = {
  msSincePreviousPrompt: number | null;
  msSincePreviousTurnEnd: number | null;
};

/** The ids of the prompt rows one telemetry batch materialized. */
export type RecordWorkbenchPromptsResult = {
  insertedPromptIds: string[];
};

/** A pending prompt row with the text and timing its event carried, before pairing. */
export type PendingPromptCandidate = {
  promptId: string;
  text: string;
  occurredAt: Date;
  msSincePreviousPrompt: number | null;
  msSincePreviousTurnEnd: number | null;
};

/** A user_prompt transcript row, the half of the pair that has an ordinal. */
export type TranscriptUserPromptRow = {
  ordinal: number;
  text: string;
  occurredAt: Date;
};

/** The two streams one session's prompts arrive on, each in its own order. */
export type PairPromptsToTranscriptInput = {
  prompts: readonly PendingPromptCandidate[];
  userPromptRows: readonly TranscriptUserPromptRow[];
};

/** A pending prompt paired to its transcript row and numbered for the judge. */
export type ScorableWorkbenchPrompt = {
  promptId: string;
  /** 1-based, in conversation order: the number the judge cites back. */
  promptNumber: number;
  ordinal: number;
  text: string;
  msSincePreviousPrompt: number | null;
  msSincePreviousTurnEnd: number | null;
};

/** One text-bearing transcript row as the judge sees it. */
export type PromptScoreTranscriptEntry = {
  ordinal: number;
  role: AgentMessageRole;
  text: string;
};

/** Everything the judge needs to score one session's prompts in their conversation. */
export type PromptScoreSessionContext = {
  assessmentId: string;
  agentSessionId: string;
  sessionTitle: string;
  /** The brief's body, so the judge knows what the candidate is building. */
  briefBody: string | null;
  prompts: ScorableWorkbenchPrompt[];
  /** The whole session, oldest first. */
  transcript: PromptScoreTranscriptEntry[];
};

/** One render of a session for the judge, at one cap on assistant text. */
export type RenderSessionTranscriptInput = {
  transcript: readonly PromptScoreTranscriptEntry[];
  prompts: readonly ScorableWorkbenchPrompt[];
  assistantMaxChars: number;
};

/** A judge verdict resolved to the prompt row it names. */
export type ScoredWorkbenchPrompt = {
  promptId: string;
  qualityScore: number;
  qualityDimensions: PromptQualityDimensions;
  qualityRationale: string;
};

/** How one session's scoring pass ended: how many rows scored, how many swept to failed. */
export type WorkbenchPromptScoreBatchResult = {
  scoredCount: number;
  failedCount: number;
};

// The row shape the timeline mapper reads, named here because src/lib cannot
// import the database's inferred row types.
/** The columns of one stored prompt row that the timeline view is built from. */
export type StoredWorkbenchPrompt = {
  id: string;
  sessionEventId: string;
  agentSessionId: string;
  charCount: number;
  wordCount: number;
  msSincePreviousPrompt: number | null;
  msSincePreviousTurnEnd: number | null;
  scoreStatus: string;
  qualityScore: number | null;
  qualityDimensions: PromptQualityDimensions | null;
  qualityRationale: string | null;
};

/** A prompt row beside the event it references. */
export type ToWorkbenchPromptViewInput = {
  prompt: StoredWorkbenchPrompt;
  payload: PromptSubmittedPayload;
  occurredAt: Date;
};

/** One prompt as the timeline renders it: the text from its event, timing, and the advisory score. */
export type WorkbenchPromptView = {
  id: string;
  sessionEventId: string;
  agentSessionId: string;
  occurredAt: Date;
  text: string;
  textTruncated: boolean;
  charCount: number;
  wordCount: number;
  msSincePreviousPrompt: number | null;
  msSincePreviousTurnEnd: number | null;
  scoreStatus: PromptScoreStatus;
  qualityScore: number | null;
  qualityDimensions: PromptQualityDimensions | null;
  qualityRationale: string | null;
};

/** One agent session as the transcript viewer lists it; the transcript itself is paged separately. */
export type WorkbenchSessionSummary = {
  id: string;
  worktreeId: string;
  worktreeName: string | null;
  title: string;
  status: AgentSessionStatus;
  /** The session that started this one as a sub-agent, or null for a top-level session. */
  parentAgentSessionId: string | null;
  agentType: string | null;
  model: string | null;
  provider: AgentProviderKind;
  turnCount: number;
  inputTokens: number;
  outputTokens: number;
  reportedCostNanoUsd: number;
  createdAt: Date;
  lastMessageAt: Date | null;
};

/** Input to name the harness a candidate leaned on during one assessment. */
export type DescribePreferredHarnessInput = {
  environment: AssessmentEnvironment;
  sessions: readonly WorkbenchSessionSummary[];
};

/** The preferred harness as a KPI tile reads it. */
export type PreferredHarnessReading = {
  value: string;
  detail: string;
};

/** One terminal command as the command log renders it, secret-redacted at the daemon. */
export type WorkbenchTerminalCommandView = {
  id: string;
  worktreeName: string | null;
  command: string;
  commandTruncated: boolean;
  exitCode: number | null;
  durationMs: number;
  occurredAt: Date;
};

/** One page of an assessment's terminal commands, newest first. */
export type WorkbenchTerminalCommandPage = {
  commands: WorkbenchTerminalCommandView[];
  page: number;
  pageCount: number;
  totalCount: number;
};

/** Everything the workbench rollup computes from, and nothing it does not. */
export type ComputeWorkbenchMetricsInput = {
  events: readonly StoredSessionEvent[];
  prompts: readonly ScoredPromptInput[];
  /** The candidate's counted commit SHAs, for the workbench-pushed share. */
  countedCommitShas: readonly string[];
  /** Top-level sessions only; sub-agent sessions are counted apart. */
  sessionCount: number;
  /** Each sub-agent session's agent type, keyed by session id, so its activity is counted apart. */
  subagentTypeBySessionId: ReadonlyMap<string, string | null>;
  /** Every worktree the assessment ever held, deleted ones included. */
  worktreeCount: number;
  /** Which sources reported, so browser- and daemon-derived fields null out when absent. */
  presentSources: readonly SessionEventSource[];
  /** Which sources emitted a heartbeat, so the presence and diff-review group nulls out when none did. */
  heartbeatSources: readonly SessionEventSource[];
  /** Edit ledger rows grouped by status, for the rejected and modified edit counts. */
  codeEditStatusCounts: readonly CodeEditStatusCount[];
  /** The promise the candidate accepted, so full-hook-set fields null out before V5. */
  disclosureVersion: AssessmentDisclosureVersion;
};

/** What a recompute wrote and how many events it folded in, for the step's log. */
export type RecomputeWorkbenchMetricsResult = {
  eventCount: number;
  metrics: WorkbenchMetrics;
};

// Counts are 0 when nothing matched; anything with a denominator, a median, or an
// extremum is null, because "did none" and "we have no data" are different answers.
/** The computed workbench rollup: the metrics row minus its id and bookkeeping. */
export type WorkbenchMetrics = {
  promptCount: number;
  medianPromptGapMs: number | null;
  medianPromptChars: number | null;
  // Browser-derived: null (not zero) when no browser source reported.
  activeMs: number | null;
  idleMs: number | null;
  agentTurnCount: number;
  interruptCount: number;
  failedTurnCount: number;
  toolUseCount: number;
  manualSaveCount: number;
  manualLinesChanged: number;
  terminalCommandCount: number;
  diffReviewMs: number | null;
  diffReviewCount: number | null;
  reviewAfterTurnRate: number | null;
  worktreeCount: number;
  sessionCount: number;
  // Full-hook-set fields: null (not zero) unless the harness reported under disclosure V5+.
  subagentCount: number | null;
  subagentToolCallCount: number | null;
  subagentTypeCounts: SubagentTypeCounts | null;
  permissionPromptCount: number | null;
  compactionCount: number | null;
  planModePromptCount: number | null;
  // Edit-ledger fields: null (not zero) unless the harness reported under disclosure V6+.
  rejectedEditCount: number | null;
  modifiedEditCount: number | null;
  workbenchCommitShare: number | null;
  /** Null until 09b scores prompts. */
  promptQualityMean: number | null;
  firstActivityAt: Date | null;
  lastActivityAt: Date | null;
  /** The largest receivedAt folded in, the watermark a later rollup compares against. */
  computedThroughReceivedAt: Date | null;
};

/** The workbench metrics the panel renders, nulls preserved as dashes. */
export type WorkbenchMetricsView = {
  activeMs: number | null;
  idleMs: number | null;
  promptCount: number;
  medianPromptGapMs: number | null;
  medianPromptChars: number | null;
  promptQualityMean: number | null;
  agentTurnCount: number;
  interruptCount: number;
  failedTurnCount: number;
  toolUseCount: number;
  diffReviewMs: number | null;
  diffReviewCount: number | null;
  reviewAfterTurnRate: number | null;
  manualSaveCount: number;
  manualLinesChanged: number;
  terminalCommandCount: number;
  worktreeCount: number;
  sessionCount: number;
  subagentCount: number | null;
  subagentToolCallCount: number | null;
  subagentTypeCounts: SubagentTypeCounts | null;
  permissionPromptCount: number | null;
  compactionCount: number | null;
  planModePromptCount: number | null;
  rejectedEditCount: number | null;
  modifiedEditCount: number | null;
  firstActivityAt: Date | null;
  lastActivityAt: Date | null;
};

/** What the coverage note reads: the workbench share of counted commits and any capture-config change. */
export type WorkbenchCoverageView = {
  /** An unrounded fraction in [0, 1], or null when there are no counted commits yet. */
  workbenchCommitShare: number | null;
  /** The latest commit that changed the committed capture configuration, or null. */
  captureConfigChange: CaptureConfigChange | null;
  midSessionSettingsChange: MidSessionSettingsChange | null;
  /** True when a V7 own-harness session ran but no working-tree snapshot ever arrived. */
  snapshotsUnavailable: boolean;
};

/** What resolving a workbench disclosure reads: the stored rollup and who is asking. */
export type ResolveWorkbenchDisclosureInput = {
  audience: DashboardAudience;
  status: AssessmentStatus;
  /** The stored rollup, or null when none has been computed yet. */
  metrics: WorkbenchMetrics | null;
  /** True when a metrics row, session event, or agent session exists, so activity precedes the first rollup. */
  hasActivity: boolean;
  prompts: WorkbenchPromptView[];
  sessions: WorkbenchSessionSummary[];
  /** The latest completed reasoning snapshot, or null when none has completed. */
  reasoning: ReasoningGraphView | null;
  captureConfigChange: CaptureConfigChange | null;
  midSessionSettingsChange: MidSessionSettingsChange | null;
  snapshotsUnavailable: boolean;
};

// A version-tagged union, not one optional-laden shape: a candidate mid-assessment
// is PendingSubmission, not an Available with everything nulled.
/** How a resolved dashboard's workbench mirror renders. */
export type WorkbenchDisclosure =
  | {
      kind: WorkbenchDisclosureKind.Available;
      metrics: WorkbenchMetricsView;
      coverage: WorkbenchCoverageView;
      prompts: WorkbenchPromptView[];
      sessions: WorkbenchSessionSummary[];
      reasoning: ReasoningGraphView | null;
    }
  | { kind: WorkbenchDisclosureKind.PendingSubmission }
  | { kind: WorkbenchDisclosureKind.NoActivity };

/** The workbench mirror once it has something to show. */
export type AvailableWorkbenchDisclosure = Extract<
  WorkbenchDisclosure,
  { kind: WorkbenchDisclosureKind.Available }
>;

// /////////////////////////////////////////////
/* Reasoning graph */
// /////////////////////////////////////////////
// The graph value types (ReasoningNode, ReasoningEdge, ReasoningEvidenceRef,
// ReasoningOpenThread, ReasoningGraph) are jsonb payloads, canonical in schemas.ts.

/** Which agent-session ordinal each session is covered through; absent means 0. */
export type ReasoningSessionWatermarks = Record<string, number>;

/** The latest completed snapshot as the timeline UI reads it. */
export type ReasoningGraphView = {
  nodes: ReasoningNode[];
  edges: ReasoningEdge[];
  narrative: string;
  openThreads: ReasoningOpenThread[];
  asOf: string;
  isFinal: boolean;
  carriedOverRemainder: boolean;
  snapshotCount: number;
};

/** One chunk of compacted activity, keyed by its first line's evidence key. */
export type ReasoningSliceChunk = {
  /** The evidence key of the chunk's first line, its stable id across retries. */
  key: string;
  text: string;
  /** Every evidence key the chunk's text cites, for the verifier to check against. */
  refKeys: Set<string>;
  /** The subset of `refKeys` that are prompts, which count as strong evidence alone. */
  promptKeys: Set<string>;
};

/** The compacted, chunked activity between two watermarks. */
export type ReasoningSlice = {
  chunks: ReasoningSliceChunk[];
  /** Every evidence key across all chunks, and each key's derived ISO timestamp. */
  refIndex: Map<string, string>;
};

/** One stored session event as the slice builder reads it, carrying its row id. */
export type ReasoningSliceEvent = StoredSessionEvent & { id: string };

/** One agent transcript row as the slice builder reads it, cited by session and ordinal. */
export type ReasoningSliceMessage = {
  agentSessionId: string;
  ordinal: number;
  occurredAt: Date;
  entry: AgentTranscriptEntry;
};

/** One counted commit as the slice builder reads it, cited by its sha. */
export type ReasoningSliceCommit = {
  sha: string;
  message: string;
  committedAt: Date;
};

/** The recorded activity one snapshot run compacts into chunks. */
export type BuildReasoningSliceInput = {
  events: ReasoningSliceEvent[];
  messages: ReasoningSliceMessage[];
  commits: ReasoningSliceCommit[];
  /** The prior graph's latest node end, so earlier items are tagged `(late)`; null on the first run. */
  priorLastNodeEndedAt: string | null;
  /** The running size past which the next prompt starts a new chunk; the reasoning graph's cap by default. */
  chunkMaxChars?: number;
  /** How much of each item is rendered; compact by default. */
  detail?: ReasoningSliceDetail;
};

/** What building the judge's two-turn conversation reads for one chunk. */
export type BuildReasoningMessagesInput = {
  briefBody: string | null;
  /** The prior graph's nodes, rendered as a compact index — full summaries are not sent. */
  priorNodes: ReasoningNode[];
  priorNarrative: string;
  openThreads: ReasoningOpenThread[];
  /** How many nodes the graph can still take, so the judge stays within budget. */
  nodesRemaining: number;
  chunkText: string;
  /** On a retry, the keys the last attempt cited but was not shown; null on the first attempt. */
  failureSummary: string | null;
};

/** What verifying one chunk's delta reads: the delta and the keys the chunk showed. */
export type VerifyReasoningEvidenceInput = {
  delta: ReasoningGraphDelta;
  /** Every evidence key the chunk actually showed the model. */
  refKeys: Set<string>;
  /** The subset of shown keys that are prompts, which count as strong evidence. */
  promptKeys: Set<string>;
};

/** One assessment the scheduler decided to enqueue, with its dedup key and trigger. */
export type ReasoningSnapshotCandidate = {
  assessmentId: string;
  trigger: ReasoningSnapshotTrigger;
  /** `String(countedCommitCount)` for a scheduled run, `"final"` for a freeze run. */
  dedupKey: string;
};

/** What the scheduler's one-pass scan returns for the cron to fan out. */
export type ListReasoningSnapshotCandidatesResult = {
  candidates: ReasoningSnapshotCandidate[];
  orphanedCount: number;
};

/** The event a reasoning snapshot run is triggered with. */
export type ClaimReasoningSnapshotInput = {
  assessmentId: string;
  trigger: ReasoningSnapshotTrigger;
};

/** What claiming a run returns: the row to fill and how to process it. */
export type ClaimReasoningSnapshotResult = {
  snapshotId: string;
  sequence: number;
  chunkKeys: string[];
  isEmptySlice: boolean;
};

/** What one chunk's judge pass reports back to the worker. */
export type JudgeReasoningChunkResult = {
  addedNodeCount: number;
  droppedNodeCount: number;
  droppedRefCount: number;
};

/** The surviving delta after unshown citations are dropped, with the drop counts. */
export type VerifiedReasoningDelta = {
  delta: ReasoningGraphDelta;
  droppedNodeCount: number;
  droppedRefCount: number;
};

/** What merging one verified delta into the running graph reads. */
export type MergeReasoningGraphDeltaInput = {
  graph: ReasoningGraph;
  delta: ReasoningGraphDelta;
  /** The claiming row's sequence, minted into each new node's id. */
  sequence: number;
  /** Each evidence key's derived ISO time, for a node's `startedAt`/`endedAt` span. */
  evidenceTimes: Map<string, string>;
};

/** The extended graph plus the narrative and threads carried on the delta. */
export type MergeReasoningGraphDeltaResult = {
  graph: ReasoningGraph;
  narrative: string;
  openThreads: ReasoningOpenThread[];
  /** New nodes that survived the node budget. */
  addedNodeCount: number;
  /** New nodes the budget refused, lowest-confidence first. */
  droppedNodeCount: number;
};

// /////////////////////////////////////////////
/* Assessment detail readings */
// /////////////////////////////////////////////

/** One reasoning step laid along the approach strip, placed as fractions of the whole span. */
export type ReasoningStripSegment = {
  nodeId: string;
  family: ReasoningStepFamily;
  title: string;
  /** The time drawn for this step, after overlap with the step before is clipped. */
  durationMs: number;
  startFraction: number;
  widthFraction: number;
};

/** How much of the drawn time one step family took. */
export type ReasoningFamilyShare = {
  family: ReasoningStepFamily;
  durationMs: number;
  /** A fraction of the drawn time in [0, 1]; idle gaps are not counted. */
  share: number;
};

/** The reasoning graph flattened onto one time strip: segments, pivot markers, and family shares. */
export type ReasoningStrip = {
  totalMs: number;
  segments: ReasoningStripSegment[];
  /** Where each pivot landed along the strip, ascending. */
  pivotFractions: number[];
  familyShares: ReasoningFamilyShare[];
};

/** The highest- and lowest-scored prompts of an assessment. */
export type PromptExtremes = {
  strongest: WorkbenchPromptView;
  weakest: WorkbenchPromptView;
};

/** One working habit and the facts behind it. */
export type WorkingHabit = {
  kind: WorkingHabitKind;
  /** One plain-English sentence reading the stats below it. */
  summary: string;
  /** Measured stats only, non-zero first. */
  stats: WorkingHabitStat[];
};

/** One counted behavior inside a working habit, split so the number can lead. */
export type WorkingHabitStat = {
  kind: WorkingHabitStatKind;
  value: string;
  label: string;
  isZero: boolean;
};

/** A narrative split into its opening paragraph and whatever follows it. */
export type NarrativeLead = {
  lead: string;
  rest: string | null;
};
