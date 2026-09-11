import type { AssessmentEnvironment, AssessmentStatus } from "@/lib/enums/assessments";
import type {
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import type { WorkbenchServerFrame, WorkbenchWorktree } from "@/lib/schemas";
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
  | { kind: WorkbenchDispatchKind.WorktreeActivated; worktreeId: string };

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
