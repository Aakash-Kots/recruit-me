import * as vscode from "vscode";
import {
  WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
} from "@/lib/constants/workbench";
import {
  HARNESS_EXTENSION_MARKETPLACE_URL,
  HARNESS_HEARTBEAT_INTERVAL_MS,
} from "@/lib/constants/harness";
import {
  DwellMachineInputKind,
  DwellTransitionKind,
  IdleMachineInputKind,
} from "@/lib/enums/workbench";
import { classifyTelemetryResponse } from "@/lib/helpers/workbench/classify-telemetry-response";
import { computeDwellTransitions } from "@/lib/helpers/workbench/compute-dwell-transitions";
import { computeIdleTransitions } from "@/lib/helpers/workbench/compute-idle-transitions";
import { createTelemetryQueue } from "@/lib/helpers/workbench/create-telemetry-queue";
import { decodeUnverifiedHmacPayload } from "@/lib/helpers/common/hmac-token";
import {
  harnessIdentitySchema,
  harnessPushTokenPayloadSchema,
  type HarnessIdentity,
} from "@/lib/schemas";
import type {
  DwellMachineInput,
  DwellMachineState,
  IdleMachineInput,
  IdleMachineState,
  TelemetryQueue,
  TelemetryQueueConfig,
} from "@/lib/types/workbench";
import {
  toDiffFileViewedDraft,
  toDiffPanelDwellDraft,
} from "./emitters/diffs.ts";
import { toHeartbeatDraft } from "./emitters/presence.ts";
import { toIdleDraft } from "./emitters/idle.ts";
import { isAgentCausedSave, toFileSavedDraft } from "./emitters/saves.ts";
import { toTerminalCommandDraft } from "./emitters/terminal.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The stored credential a connected clone captures under. */
type ExtensionConnection = {
  pushToken: string;
  apiOrigin: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One key holds the whole connection so a disconnect is a single delete.
const CONNECTION_SECRET_KEY = "telos.connection";

const TELEMETRY_ROUTE = "/api/harness/telemetry";
const IDENTITY_ROUTE = "/api/harness/me";

// The extension is long-lived like the daemon, so it mirrors the daemon's queue:
// no byte budget, only the batch-size cap, since it never sends from a teardown.
const EXTENSION_TELEMETRY_QUEUE_CONFIG: TelemetryQueueConfig = {
  flushEventCount: WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT,
  flushIntervalMs: WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
  maxEvents: WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS,
  maxBatchEvents: WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  beaconMaxBytes: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The one workspace folder is the harness's clone; its path is what `/me`
// stamps the assessment's single worktree with.
/** The absolute path of the workspace folder the harness runs in, or null. */
function workspaceFolderPath(): string | null {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
}

// A path that climbs out of the workspace or is empty cannot be a worktree file,
// so it is dropped rather than sent for the edge to reject.
/** A workspace file's path relative to the worktree root, or null if outside it. */
function toWorktreeRelativePath(uri: vscode.Uri): string | null {
  const relative = vscode.workspace.asRelativePath(uri, false);
  if (
    relative === "" ||
    relative.startsWith("..") ||
    relative.startsWith("/")
  ) {
    return null;
  }
  return relative;
}

// A diff tab the candidate is looking at: its modified side is the file under
// review; nothing is under review while the window is unfocused.
/** The worktree-relative path of the focused diff tab's modified file, or null. */
function activeDiffPath(): string | null {
  if (!vscode.window.state.focused) return null;
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (tab === undefined || !(tab.input instanceof vscode.TabInputTextDiff)) {
    return null;
  }
  return toWorktreeRelativePath(tab.input.modified);
}

// The signature is verified on every push, so decoding here only reads the id
// the token names; a forged token still fails server-side.
/** Read a push token's assessment id and expiry without verifying its signature. */
function readTokenClaims(token: string): ExtensionConnection | null {
  const claims = decodeUnverifiedHmacPayload({
    token,
    schema: harnessPushTokenPayloadSchema,
  });
  return claims === null
    ? null
    : { pushToken: token, apiOrigin: "", assessmentId: claims.assessmentId };
}

// /////////////////////////////////////////////
/* Capture session */
// /////////////////////////////////////////////

// The whole running capture behind one connection: the queue, the editor
// subscriptions, the presence/idle/dwell machines, and the `/me` context they
// stamp events with. `stop` drains and tears all of it down.
/** Start capturing editor behavior for a connected assessment; returns its teardown. */
function startCaptureSession(
  connection: ExtensionConnection,
  onStatusChange: () => void,
): {
  stop: () => Promise<void>;
  sentCount: () => number;
  lastFlushAt: () => Date | null;
} {
  const cwd = workspaceFolderPath();
  let identity: HarnessIdentity | null = null;
  let sentCount = 0;
  let lastFlushAt: Date | null = null;

  const queue: TelemetryQueue = createTelemetryQueue({
    config: EXTENSION_TELEMETRY_QUEUE_CONFIG,
    transport: async (batch) => {
      const response = await fetch(
        `${connection.apiOrigin}${TELEMETRY_ROUTE}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${connection.pushToken}`,
          },
          body: JSON.stringify({
            sentAt: new Date().toISOString(),
            events: batch.events,
          }),
          signal: AbortSignal.timeout(
            WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
          ),
        },
      );
      sentCount += batch.events.length;
      lastFlushAt = new Date();
      onStatusChange();
      return classifyTelemetryResponse({
        status: response.status,
        retryAfter: response.headers.get("Retry-After"),
      });
    },
    onDropped: () => undefined,
  });

  // /me names the one worktree and the turn context; events queued before the
  // first poll lands carry no worktree, so the worktree-required kinds wait for it.
  const refreshIdentity = async (): Promise<void> => {
    try {
      const url = new URL(`${connection.apiOrigin}${IDENTITY_ROUTE}`);
      if (cwd !== null) url.searchParams.set("cwd", cwd);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${connection.pushToken}` },
        signal: AbortSignal.timeout(
          WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS,
        ),
      });
      if (!response.ok) return;
      const body: unknown = await response.json();
      const parsed = harnessIdentitySchema.safeParse(
        (body as { data?: unknown }).data,
      );
      if (parsed.success) identity = parsed.data;
    } catch {
      // Best-effort: a failed refresh keeps the last-known context.
    }
  };

  let idleState: IdleMachineState = {
    lastInputAt: Date.now(),
    idleSince: null,
  };
  let diffPanelState: DwellMachineState = { attendingSince: null };
  let diffFileState: DwellMachineState = { attendingSince: null };
  let attendingDiffPath: string | null = null;

  const feedIdle = (input: IdleMachineInput): void => {
    const step = computeIdleTransitions(idleState, input);
    idleState = step.state;
    if (step.transition === null) return;
    const { draft, occurredAt } = toIdleDraft(
      step.transition,
      identity?.worktreeId ?? null,
    );
    queue.track(draft, occurredAt);
  };

  const feedDiffPanel = (input: DwellMachineInput): void => {
    const step = computeDwellTransitions(diffPanelState, input);
    diffPanelState = step.state;
    if (step.transition === null || identity === null) return;
    if (step.transition.kind !== DwellTransitionKind.Ended) return;
    const { draft, occurredAt } = toDiffPanelDwellDraft({
      transition: step.transition,
      worktreeId: identity.worktreeId,
      lastTurnCompletedAt: identity.lastTurnCompletedAt,
    });
    queue.track(draft, occurredAt);
  };

  const feedDiffFile = (input: DwellMachineInput, path: string): void => {
    const step = computeDwellTransitions(diffFileState, input);
    diffFileState = step.state;
    if (step.transition === null || identity === null) return;
    if (step.transition.kind !== DwellTransitionKind.Ended) return;
    const { draft, occurredAt } = toDiffFileViewedDraft({
      transition: step.transition,
      worktreeId: identity.worktreeId,
      path,
    });
    queue.track(draft, occurredAt);
  };

  // Reconcile both dwell machines to whatever diff is on screen now; a file swap
  // closes the old file's segment and opens the new one.
  const reconcileDiff = (): void => {
    const now = Date.now();
    const path = activeDiffPath();
    feedDiffPanel({
      kind:
        path !== null
          ? DwellMachineInputKind.AttentionGained
          : DwellMachineInputKind.AttentionLost,
      at: now,
    });
    if (path === attendingDiffPath) return;
    if (attendingDiffPath !== null) {
      feedDiffFile(
        { kind: DwellMachineInputKind.Stopped, at: now },
        attendingDiffPath,
      );
    }
    if (path !== null) {
      feedDiffFile(
        { kind: DwellMachineInputKind.AttentionGained, at: now },
        path,
      );
    }
    attendingDiffPath = path;
  };

  const savedContent = new Map<string, string>();
  const startedShellExecutions = new Map<
    vscode.TerminalShellExecution,
    number
  >();

  const disposables: vscode.Disposable[] = [
    vscode.workspace.onDidChangeTextDocument(() =>
      feedIdle({ kind: IdleMachineInputKind.Input, at: Date.now() }),
    ),
    vscode.window.onDidChangeTextEditorSelection(() =>
      feedIdle({ kind: IdleMachineInputKind.Input, at: Date.now() }),
    ),
    vscode.window.onDidChangeWindowState((state) => {
      if (state.focused) {
        feedIdle({ kind: IdleMachineInputKind.BecameVisible, at: Date.now() });
      }
      reconcileDiff();
    }),
    vscode.window.onDidChangeActiveTextEditor(() => reconcileDiff()),
    vscode.window.tabGroups.onDidChangeTabs(() => reconcileDiff()),
    vscode.window.onDidChangeActiveTerminal(() =>
      feedIdle({ kind: IdleMachineInputKind.Input, at: Date.now() }),
    ),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (identity === null) return;
      const path = toWorktreeRelativePath(document.uri);
      if (path === null) return;
      feedIdle({ kind: IdleMachineInputKind.Input, at: Date.now() });
      if (
        isAgentCausedSave({
          path,
          savedAtMs: Date.now(),
          recentAgentFileWrites: identity.recentAgentFileWrites,
        })
      ) {
        savedContent.set(path, document.getText());
        return;
      }
      const previousContent = savedContent.get(path) ?? "";
      const nextContent = document.getText();
      savedContent.set(path, nextContent);
      queue.track(
        toFileSavedDraft({
          path,
          previousContent,
          nextContent,
          worktreeId: identity.worktreeId,
        }),
      );
    }),
    vscode.window.onDidEndTerminalShellExecution((event) => {
      if (identity === null) return;
      feedIdle({ kind: IdleMachineInputKind.Input, at: Date.now() });
      const command = event.execution.commandLine.value;
      if (command.trim() === "") return;
      const { draft, occurredAt } = toTerminalCommandDraft({
        command,
        exitCode: event.exitCode ?? null,
        startedAtMs: startedShellExecutions.get(event.execution) ?? Date.now(),
        endedAtMs: Date.now(),
        worktreeId: identity.worktreeId,
      });
      startedShellExecutions.delete(event.execution);
      queue.track(draft, occurredAt);
    }),
    vscode.window.onDidStartTerminalShellExecution((event) => {
      startedShellExecutions.set(event.execution, Date.now());
    }),
  ];

  const beat = setInterval(() => {
    const now = Date.now();
    feedIdle({ kind: IdleMachineInputKind.Tick, at: now });
    feedDiffPanel({ kind: DwellMachineInputKind.Tick, at: now });
    if (attendingDiffPath !== null) {
      feedDiffFile(
        { kind: DwellMachineInputKind.Tick, at: now },
        attendingDiffPath,
      );
    }
    if (vscode.window.state.focused) {
      queue.track(
        toHeartbeatDraft({
          visible: true,
          focused: true,
          worktreeId: identity?.worktreeId ?? null,
        }),
      );
    }
    void refreshIdentity();
  }, HARNESS_HEARTBEAT_INTERVAL_MS);

  void refreshIdentity();

  return {
    stop: async () => {
      clearInterval(beat);
      for (const disposable of disposables) disposable.dispose();
      const now = Date.now();
      feedDiffPanel({ kind: DwellMachineInputKind.Stopped, at: now });
      if (attendingDiffPath !== null) {
        feedDiffFile(
          { kind: DwellMachineInputKind.Stopped, at: now },
          attendingDiffPath,
        );
      }
      await queue.drain();
      queue.dispose();
    },
    sentCount: () => sentCount,
    lastFlushAt: () => lastFlushAt,
  };
}

// /////////////////////////////////////////////
/* Extension */
// /////////////////////////////////////////////

/** Wire the connect/disconnect/status commands and resume any stored connection. */
export function activate(context: vscode.ExtensionContext): void {
  let session: ReturnType<typeof startCaptureSession> | null = null;

  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    0,
  );
  statusBar.command = "telos.showStatus";
  context.subscriptions.push(statusBar);

  const renderStatus = (assessmentId: string | null): void => {
    if (assessmentId === null) {
      statusBar.hide();
      return;
    }
    const sent = session === null ? 0 : session.sentCount();
    statusBar.text = `$(pulse) Telos ${sent}`;
    statusBar.tooltip = `Capturing editor activity for assessment ${assessmentId}.`;
    statusBar.show();
  };

  const readConnection = async (): Promise<ExtensionConnection | null> => {
    const raw = await context.secrets.get(CONNECTION_SECRET_KEY);
    if (raw === undefined) return null;
    try {
      return JSON.parse(raw) as ExtensionConnection;
    } catch {
      return null;
    }
  };

  const beginSession = (connection: ExtensionConnection): void => {
    session = startCaptureSession(connection, () =>
      renderStatus(connection.assessmentId),
    );
    renderStatus(connection.assessmentId);
  };

  const connect = async (): Promise<void> => {
    const token = await vscode.window.showInputBox({
      title: "Telos: push token",
      prompt: "Paste the push token from the assessment page.",
      password: true,
      ignoreFocusOut: true,
    });
    if (token === undefined || token.trim() === "") return;

    const claims = readTokenClaims(token.trim());
    if (claims === null) {
      void vscode.window.showErrorMessage(
        "That push token is not valid. Regenerate it and try again.",
      );
      return;
    }

    const apiOrigin = await vscode.window.showInputBox({
      title: "Telos: ingest origin",
      prompt: "Paste the ingest origin shown beside the token.",
      ignoreFocusOut: true,
    });
    if (apiOrigin === undefined || apiOrigin.trim() === "") return;

    const connection: ExtensionConnection = {
      pushToken: token.trim(),
      apiOrigin: apiOrigin.trim().replace(/\/+$/, ""),
      assessmentId: claims.assessmentId,
    };

    await context.secrets.store(
      CONNECTION_SECRET_KEY,
      JSON.stringify(connection),
    );
    await session?.stop();
    beginSession(connection);
    void vscode.window.showInformationMessage(
      "Telos: connected. Your editor activity is captured while this window is open.",
    );
  };

  const disconnect = async (): Promise<void> => {
    await context.secrets.delete(CONNECTION_SECRET_KEY);
    await session?.stop();
    session = null;
    renderStatus(null);
    void vscode.window.showInformationMessage("Telos: disconnected.");
  };

  const showStatus = async (): Promise<void> => {
    const connection = await readConnection();
    if (connection === null) {
      const choice = await vscode.window.showInformationMessage(
        "Telos: not connected.",
        "Connect",
        "Open Marketplace",
      );
      if (choice === "Connect") await connect();
      if (choice === "Open Marketplace") {
        void vscode.env.openExternal(
          vscode.Uri.parse(HARNESS_EXTENSION_MARKETPLACE_URL),
        );
      }
      return;
    }
    const lastFlush = session?.lastFlushAt() ?? null;
    const sent = session?.sentCount() ?? 0;
    const choice = await vscode.window.showInformationMessage(
      `Telos: connected to ${connection.assessmentId}. ${sent} events sent` +
        (lastFlush === null
          ? "."
          : `, last at ${lastFlush.toLocaleTimeString()}.`),
      "Disconnect",
    );
    if (choice === "Disconnect") await disconnect();
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("telos.connect", () => void connect()),
    vscode.commands.registerCommand(
      "telos.disconnect",
      () => void disconnect(),
    ),
    vscode.commands.registerCommand(
      "telos.showStatus",
      () => void showStatus(),
    ),
  );

  void readConnection().then((connection) => {
    if (connection !== null) beginSession(connection);
  });
}

/** No teardown beyond the disposables VS Code owns; the session drains on disconnect. */
export function deactivate(): void {}
