import { readFile, readdir, readlink } from "node:fs/promises";
import {
  WORKBENCH_PREVIEW_PORT_SCAN_INTERVAL_MS,
  WORKBENCH_PROTOCOL_VERSION,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  ControlServerFrameKind,
  PreviewPortTransitionKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { parseProcNetTcp } from "@/lib/helpers/workbench/parse-proc-net-tcp";
import { reduceListeningPorts } from "@/lib/helpers/workbench/reduce-listening-ports";
import { toPreviewBindScope } from "@/lib/helpers/workbench/to-preview-bind-scope";
import type { ListeningPort, WorkbenchWorktree } from "@/lib/schemas";
import type {
  ListeningPortsState,
  ScannedListeningPort,
} from "@/lib/types/workbench";
import type { PreviewProxyManager } from "./preview-proxy-manager.ts";
import type { TelemetryForwarder } from "../telemetry/telemetry-forwarder.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatePortWatcherInput = {
  broadcaster: Broadcaster;
  forwarder: TelemetryForwarder;
  /** Fronts each dev port with a Host-rewriting proxy the browser links instead. */
  proxyManager: PreviewProxyManager;
  /** The live worktree set, longest-prefix matched against a listener's cwd. */
  readWorktrees: () => readonly WorkbenchWorktree[];
};

/** What a listening pid tells us about a port, captured once when it opens. */
type PortAttribution = {
  processName: string | null;
  worktreeId: string | null;
};

/** The Control attach a reconnecting tab sends, so its list is republished to it. */
export type PortControlAttachInput = {
  socket: WorkbenchSocket;
};

/** The daemon's dev-server watcher: the `/proc` scan loop and its control feed. */
export type PortWatcher = {
  /** Begin scanning `/proc`; called once bootstrap reaches Ready. */
  start: () => void;
  /** Stop the scan loop, so a graceful shutdown leaves no timer behind. */
  stop: () => void;
  handleControlAttach: (input: PortControlAttachInput) => void;
};

// /////////////////////////////////////////////
/* Watcher */
// /////////////////////////////////////////////

// The whole listening set is published on every change, never a delta, so a tab
// that reconnects is made current by one frame with no replay dependence.
/** Create the watcher that turns listening sockets into the browser's Preview menu. */
export function createPortWatcher({
  broadcaster,
  forwarder,
  proxyManager,
  readWorktrees,
}: CreatePortWatcherInput): PortWatcher {
  let state: ListeningPortsState = { tracked: {} };
  const portsById = new Map<number, ListeningPort>();
  let timer: ReturnType<typeof setInterval> | null = null;
  // A scan awaits attribution, so a slow tick must not overlap the next and
  // double-fold the same sockets into the tracked state.
  let isScanning = false;

  // /////////////////////////////////////////////
  /* Publishing */
  // /////////////////////////////////////////////

  function sortedPorts(): ListeningPort[] {
    return [...portsById.values()].sort((left, right) => left.port - right.port);
  }

  function publishPorts(): void {
    const ports = sortedPorts();
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Ports,
      payload: { ports },
    }));
  }

  // /////////////////////////////////////////////
  /* Attribution */
  // /////////////////////////////////////////////

  // The longest matching worktree wins, so a nested worktree is preferred over
  // the repo it sits inside; a cwd outside every worktree stays null.
  function toWorktreeId(cwd: string): string | null {
    let best: WorkbenchWorktree | null = null;
    for (const worktree of readWorktrees()) {
      if (cwd !== worktree.path && !cwd.startsWith(`${worktree.path}/`)) continue;
      if (best === null || worktree.path.length > best.path.length) best = worktree;
    }
    return best?.id ?? null;
  }

  // `comm` over `cmdline`: the 15-char process name is a display label, never the
  // full argv a candidate's command might carry.
  async function describeProcess(pid: string): Promise<PortAttribution> {
    let processName: string | null = null;
    try {
      processName = (await readFile(`/proc/${pid}/comm`, "utf8")).trim() || null;
    } catch {
      // A pid that exited between scan and read leaves the name null.
    }

    let worktreeId: string | null = null;
    try {
      worktreeId = toWorktreeId(await readlink(`/proc/${pid}/cwd`));
    } catch {
      // Same race, or a cwd the daemon cannot resolve; the port is still reported.
    }

    return { processName, worktreeId };
  }

  // Walked only when a port actually opened, and at most one pass over `/proc`:
  // the inode a LISTEN row carries is matched against each pid's socket fds.
  async function attributeOpened(
    inodeByPort: Map<number, string>,
  ): Promise<Map<number, PortAttribution>> {
    const portByInode = new Map<string, number>();
    for (const [port, inode] of inodeByPort) portByInode.set(inode, port);

    const attributions = new Map<number, PortAttribution>();
    let pids: string[];
    try {
      pids = await readdir("/proc");
    } catch {
      return attributions;
    }

    for (const pid of pids) {
      if (attributions.size === inodeByPort.size) break;
      if (!/^\d+$/.test(pid)) continue;

      let fds: string[];
      try {
        fds = await readdir(`/proc/${pid}/fd`);
      } catch {
        continue;
      }

      for (const fd of fds) {
        let link: string;
        try {
          link = await readlink(`/proc/${pid}/fd/${fd}`);
        } catch {
          continue;
        }
        const inode = /^socket:\[(\d+)\]$/.exec(link)?.[1];
        const port = inode === undefined ? undefined : portByInode.get(inode);
        if (port === undefined || attributions.has(port)) continue;
        attributions.set(port, await describeProcess(pid));
      }
    }

    return attributions;
  }

  // /////////////////////////////////////////////
  /* Scan loop */
  // /////////////////////////////////////////////

  async function scan(): Promise<void> {
    const [tcp, tcp6] = await Promise.all([
      readFile("/proc/net/tcp", "utf8").catch(() => ""),
      readFile("/proc/net/tcp6", "utf8").catch(() => ""),
    ]);

    const ownedPorts = proxyManager.ownedPorts();
    const inodeByPort = new Map<number, string>();
    const scanned: ScannedListeningPort[] = [];
    for (const socket of [...parseProcNetTcp(tcp), ...parseProcNetTcp(tcp6)]) {
      // A companion proxy is a LISTEN row too; excluded here so it is never
      // reported as a phantom dev server nor recursively proxied.
      if (ownedPorts.has(socket.port)) continue;
      inodeByPort.set(socket.port, socket.inode);
      scanned.push({ port: socket.port, bindScope: toPreviewBindScope(socket.address) });
    }

    const now = Date.now();
    const { state: nextState, transitions } = reduceListeningPorts({
      state,
      scan: scanned,
      now,
    });
    state = nextState;
    if (transitions.length === 0) return;

    const openedInodes = new Map<number, string>();
    for (const transition of transitions) {
      if (transition.kind !== PreviewPortTransitionKind.Opened) continue;
      const inode = inodeByPort.get(transition.port);
      if (inode !== undefined) openedInodes.set(transition.port, inode);
    }
    const attributions =
      openedInodes.size > 0
        ? await attributeOpened(openedInodes)
        : new Map<number, PortAttribution>();

    for (const transition of transitions) {
      if (transition.kind === PreviewPortTransitionKind.Opened) {
        const { processName, worktreeId } = attributions.get(transition.port) ?? {
          processName: null,
          worktreeId: null,
        };
        // Fronted with a Host-rewriting proxy the browser links instead, so the
        // dev server's host check passes on the forwarded subdomain.
        const previewPort = proxyManager.ensureProxy(transition.port);
        portsById.set(transition.port, {
          port: transition.port,
          bindScope: transition.bindScope,
          processName,
          worktreeId,
          openedAt: transition.openedAt,
          previewPort,
        });
        forwarder.track({
          kind: AssessmentSessionEventKind.PreviewPortOpened,
          worktreeId,
          agentSessionId: null,
          payload: { port: transition.port, bindScope: transition.bindScope, processName },
        });
      } else {
        const closed = portsById.get(transition.port);
        portsById.delete(transition.port);
        proxyManager.closeProxy(transition.port);
        forwarder.track({
          kind: AssessmentSessionEventKind.PreviewPortClosed,
          worktreeId: closed?.worktreeId ?? null,
          agentSessionId: null,
          payload: { port: transition.port, openMs: transition.openMs },
        });
      }
    }

    publishPorts();
  }

  return {
    start: () => {
      if (timer !== null) return;
      timer = setInterval(() => {
        if (isScanning) return;
        isScanning = true;
        void scan()
          .catch((error: unknown) => {
            console.error("[preview] port scan failed", error);
          })
          .finally(() => {
            isScanning = false;
          });
      }, WORKBENCH_PREVIEW_PORT_SCAN_INTERVAL_MS);
    },

    stop: () => {
      if (timer === null) return;
      clearInterval(timer);
      timer = null;
    },

    // Self-heals a reconnecting tab: its store cleared `ports` on the socket
    // close, so the current list is replayed to just this socket.
    handleControlAttach: ({ socket }) => {
      if (portsById.size === 0) return;
      const ports = sortedPorts();
      broadcaster.publishTo(socket, CONTROL_CHANNEL_REF, (seq) => ({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq,
        kind: ControlServerFrameKind.Ports,
        payload: { ports },
      }));
    },
  };
}
