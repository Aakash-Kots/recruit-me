import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import type { RefObject } from "react";
import type {
  DiffFileStatus,
  DiffLoadStatus,
  DiffRefreshReason,
  DwellMachineInputKind,
  DwellTransitionKind,
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  EditorConflictResolution,
  IdleMachineInputKind,
  IdleTransitionKind,
  WorkbenchDiffDispatchKind,
  TelemetryQueueActionKind,
  TelemetryQueueEffectKind,
  TelemetrySendMode,
  TelemetrySendOutcomeKind,
  TerminalClosedReason,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
  WorkbenchFileTreeNodeKind,
  WorkbenchPtyStatus,
  WorkbenchSandboxStatus,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
  WorkingHabitKind,
  WorkingHabitStatKind,
} from "@/lib/enums/workbench";
import type {
  AgentTranscriptEntryInput,
  DiffFileSummary,
  SessionEventInput,
  WorkbenchClientFrame,
  WorkbenchServerFrame,
  WorkbenchWorktree,
} from "@/lib/schemas";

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
};

/** A freshly minted socket credential for a sandbox that is already running. */
export type WorkbenchAccess = {
  accessToken: string;
  daemonUrl: string;
  expiresAt: number;
};

/** The subset of a live sandbox row the open-plan chooser reads. */
export type LiveSandboxView = {
  status: WorkbenchSandboxStatus;
  providerSandboxId: string | null;
  createdAt: Date;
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

/** The worktree slice of the workbench store. */
export type WorkbenchWorktreesView = {
  worktrees: readonly WorkbenchWorktree[];
  /** The worktree every pane is scoped to; null until bootstrap reports one. */
  activeWorktreeId: string | null;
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

/** One tab in a worktree's tab strip. */
export type WorkbenchTab =
  | { kind: WorkbenchTabKind.File; id: string; path: string }
  | { kind: WorkbenchTabKind.Diff; id: string; path: string };

/** The tab slice of the workbench store, keyed by worktree id. */
export type WorkbenchTabsView = {
  tabsByWorktreeId: Readonly<Record<string, readonly WorkbenchTab[]>>;
  activeTabIdByWorktreeId: Readonly<Record<string, string | null>>;
};

/** Every transition the tab slice folds; wrapped in a `WorkbenchDispatch`. */
export type WorkbenchTabsDispatch =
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
      kind: WorkbenchTabsDispatchKind.FileOpened;
      worktreeId: string;
      path: string;
    }
  | {
      kind: WorkbenchTabsDispatchKind.DiffOpened;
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

/** A folder in the follow-up explorer, with its contents already sorted. */
export type WorkbenchFileTreeDirectory = {
  kind: WorkbenchFileTreeNodeKind.Directory;
  name: string;
  path: string;
  children: readonly WorkbenchFileTreeNode[];
  /** Whether anything beneath it changed since the submission, which opens it by default. */
  hasChanges: boolean;
};

/** A file in the follow-up explorer, with its change since the submission if it has one. */
export type WorkbenchFileTreeFile = {
  kind: WorkbenchFileTreeNodeKind.File;
  name: string;
  path: string;
  status: DiffFileStatus | null;
};

/** One row of the follow-up explorer's tree. */
export type WorkbenchFileTreeNode =
  | WorkbenchFileTreeDirectory
  | WorkbenchFileTreeFile;

/** What building the explorer tree reads: the worktree's paths and their changes. */
export type BuildWorkbenchFileTreeInput = {
  paths: readonly string[];
  statusByPath: ReadonlyMap<string, DiffFileStatus>;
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

/** One open sandbox as a workbench shell renders it: socket, fs, and terminals. */
export type WorkbenchSandboxHandle = {
  socket: WorkbenchSocketHandle;
  fs: WorkbenchFsHandle;
  /** The worktree on screen, once the daemon has listed it. */
  activeWorktree: WorkbenchWorktree | undefined;
  /** One live xterm per worktree, outliving every pane it is mounted into. */
  terminalSessionsRef: RefObject<Map<string, WorkbenchTerminalSession>>;
  /** Why the last open failed, or null while it has not. */
  errorMessage: string | null;
  isOpening: boolean;
  openSandbox: () => Promise<void>;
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

// /////////////////////////////////////////////
/* Assessment detail readings */
// /////////////////////////////////////////////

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
