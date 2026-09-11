import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import type { AssessmentEnvironment, AssessmentStatus } from "@/lib/enums/assessments";
import type {
  TerminalClosedReason,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
  WorkbenchPtyStatus,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import type {
  WorkbenchClientFrame,
  WorkbenchServerFrame,
  WorkbenchWorktree,
} from "@/lib/schemas";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";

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
  | { kind: WorkbenchDispatchKind.WorktreeActivated; worktreeId: string }
  | { kind: WorkbenchDispatchKind.TerminalOpenSent; worktreeId: string }
  | { kind: WorkbenchDispatchKind.TerminalViewed; worktreeId: string }
  | {
      kind: WorkbenchDispatchKind.TerminalRestartRequested;
      worktreeId: string;
    };

/** Which panes are open, written by the panes and read by pane toggles. */
export type WorkbenchPaneLayout = {
  isWorktreeRailOpen: boolean;
  isTerminalOpen: boolean;
  isDiffPanelOpen: boolean;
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
  /** Every frame on the channel, delivered ahead of the store dispatch. */
  onFrame: (frame: WorkbenchServerFrame) => void;
};

// Both members outlive every reconnect, which is what lets a terminal hold one
// subscription across sockets it never sees being replaced.
/** The write half of the workbench socket, handed down to whatever sends frames. */
export type WorkbenchSocketHandle = {
  /** Dropped while the socket is down; the re-`attach` on reconnect is what makes that safe. */
  send: (frame: WorkbenchClientFrame) => void;
  /** Register a channel and attach it now; the returned callback unregisters it. */
  subscribeChannel: (subscription: WorkbenchChannelSubscription) => () => void;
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
