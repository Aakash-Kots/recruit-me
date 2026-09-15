import {
  WORKBENCH_PREVIEW_PORT_CLOSE_SCANS,
  WORKBENCH_PREVIEW_RESERVED_PORTS,
} from "@/lib/constants/workbench";
import { PreviewBindScope, PreviewPortTransitionKind } from "@/lib/enums/workbench";
import type {
  ListeningPortTransition,
  ReduceListeningPortsInput,
  ReduceListeningPortsResult,
  ScannedListeningPort,
  TrackedListeningPort,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A port bound on both `0.0.0.0` and `127.0.0.1` shows up on tcp and tcp6, and
// the reachable bind is the one the Preview menu should link, so it wins.
/** Collapse a scan's duplicate ports to one entry each, dropping the reserved ports. */
function dedupeScan(
  scan: readonly ScannedListeningPort[],
): Map<number, PreviewBindScope> {
  const byPort = new Map<number, PreviewBindScope>();
  for (const { port, bindScope } of scan) {
    if (WORKBENCH_PREVIEW_RESERVED_PORTS.includes(port)) continue;
    if (bindScope === PreviewBindScope.AllInterfaces || !byPort.has(port)) {
      byPort.set(port, bindScope);
    }
  }
  return byPort;
}

// The two-scan close is what stops a dev server restarting on a config change
// from emitting a closed/opened pair each time it bounces.
/** Fold one `/proc` scan into the tracked set, reporting the ports that opened or closed. */
export function reduceListeningPorts({
  state,
  scan,
  now,
}: ReduceListeningPortsInput): ReduceListeningPortsResult {
  const scanned = dedupeScan(scan);
  const nextTracked: Record<number, TrackedListeningPort> = {};
  const transitions: ListeningPortTransition[] = [];

  for (const [port, bindScope] of scanned) {
    const existing = state.tracked[port];
    if (existing === undefined) {
      nextTracked[port] = { bindScope, openedAt: now, missedScans: 0 };
      transitions.push({
        kind: PreviewPortTransitionKind.Opened,
        port,
        bindScope,
        openedAt: now,
      });
    } else {
      nextTracked[port] = { bindScope, openedAt: existing.openedAt, missedScans: 0 };
    }
  }

  for (const [portKey, tracked] of Object.entries(state.tracked)) {
    const port = Number(portKey);
    if (scanned.has(port)) continue;
    const missedScans = tracked.missedScans + 1;
    if (missedScans >= WORKBENCH_PREVIEW_PORT_CLOSE_SCANS) {
      transitions.push({
        kind: PreviewPortTransitionKind.Closed,
        port,
        openMs: now - tracked.openedAt,
      });
    } else {
      nextTracked[port] = { ...tracked, missedScans };
    }
  }

  return { state: { tracked: nextTracked }, transitions };
}
