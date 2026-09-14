import { describe, expect, test } from "vitest";
import { WORKBENCH_DAEMON_PORT } from "@/lib/constants/workbench";
import {
  PreviewBindScope,
  PreviewPortTransitionKind,
} from "@/lib/enums/workbench";
import { reduceListeningPorts } from "@/lib/helpers/workbench/reduce-listening-ports";
import type { ListeningPortsState } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_STATE: ListeningPortsState = { tracked: {} };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceListeningPorts", () => {
  test("a port seen for the first time is reported as opened", () => {
    const { state, transitions } = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [{ port: 3000, bindScope: PreviewBindScope.AllInterfaces }],
      now: 1_000,
    });

    expect(transitions).toEqual([
      {
        kind: PreviewPortTransitionKind.Opened,
        port: 3000,
        bindScope: PreviewBindScope.AllInterfaces,
        openedAt: 1_000,
      },
    ]);
    expect(state.tracked[3000]).toEqual({
      bindScope: PreviewBindScope.AllInterfaces,
      openedAt: 1_000,
      missedScans: 0,
    });
  });

  // A server bound on both stacks appears once per protocol file; the reachable
  // bind is the one the menu should link, so the wider scope wins.
  test("a port on both tcp and tcp6 collapses to one all-interfaces entry", () => {
    const { state, transitions } = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [
        { port: 3000, bindScope: PreviewBindScope.Loopback },
        { port: 3000, bindScope: PreviewBindScope.AllInterfaces },
      ],
      now: 1_000,
    });

    expect(transitions).toHaveLength(1);
    expect(state.tracked[3000]?.bindScope).toBe(PreviewBindScope.AllInterfaces);
  });

  // The daemon's own port would otherwise show up as a candidate preview.
  test("a reserved port is dropped and never reported", () => {
    const { state, transitions } = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [
        { port: WORKBENCH_DAEMON_PORT, bindScope: PreviewBindScope.AllInterfaces },
      ],
      now: 1_000,
    });

    expect(transitions).toEqual([]);
    expect(state.tracked).toEqual({});
  });

  // One missed scan is not enough: a close only fires once the port has been
  // absent for the full threshold.
  test("a port is not closed after a single missed scan", () => {
    const opened = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [{ port: 3000, bindScope: PreviewBindScope.AllInterfaces }],
      now: 1_000,
    });
    const firstMiss = reduceListeningPorts({
      state: opened.state,
      scan: [],
      now: 2_000,
    });

    expect(firstMiss.transitions).toEqual([]);
    expect(firstMiss.state.tracked[3000]?.missedScans).toBe(1);
  });

  test("a port absent for the close threshold is reported closed with its lifetime", () => {
    const opened = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [{ port: 3000, bindScope: PreviewBindScope.AllInterfaces }],
      now: 1_000,
    });
    const firstMiss = reduceListeningPorts({
      state: opened.state,
      scan: [],
      now: 2_000,
    });
    const secondMiss = reduceListeningPorts({
      state: firstMiss.state,
      scan: [],
      now: 5_000,
    });

    expect(secondMiss.transitions).toEqual([
      { kind: PreviewPortTransitionKind.Closed, port: 3000, openMs: 4_000 },
    ]);
    expect(secondMiss.state.tracked).toEqual({});
  });

  // A dev server bouncing on a config change vanishes for one scan and returns;
  // it must not emit a closed/opened pair, and it keeps its original openedAt.
  test("a port that reappears within the close threshold never flaps", () => {
    const opened = reduceListeningPorts({
      state: EMPTY_STATE,
      scan: [{ port: 3000, bindScope: PreviewBindScope.AllInterfaces }],
      now: 1_000,
    });
    const miss = reduceListeningPorts({
      state: opened.state,
      scan: [],
      now: 2_000,
    });
    const reappear = reduceListeningPorts({
      state: miss.state,
      scan: [{ port: 3000, bindScope: PreviewBindScope.AllInterfaces }],
      now: 3_000,
    });

    expect(reappear.transitions).toEqual([]);
    expect(reappear.state.tracked[3000]).toEqual({
      bindScope: PreviewBindScope.AllInterfaces,
      openedAt: 1_000,
      missedScans: 0,
    });
  });
});
