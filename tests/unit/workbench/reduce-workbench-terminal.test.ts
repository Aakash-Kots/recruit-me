import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  TerminalClosedReason,
  TerminalServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchPtyStatus,
} from "@/lib/enums/workbench";
import { reduceWorkbenchTerminal } from "@/lib/helpers/workbench/reduce-workbench-terminal";
import type {
  WorkbenchDispatch,
  WorkbenchPtyView,
  WorkbenchTerminalView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OPEN_PTY: WorkbenchPtyView = {
  worktreeId: "wt_main",
  status: WorkbenchPtyStatus.Open,
  exitCode: null,
  signal: null,
  closedReason: null,
  hasUnseenOutput: false,
  replayGeneration: 0,
};

const EMPTY_VIEW: WorkbenchTerminalView = { ptys: {} };
const OPEN_VIEW: WorkbenchTerminalView = { ptys: { wt_main: OPEN_PTY } };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toOutputAction(worktreeId: string): WorkbenchDispatch {
  return {
    kind: WorkbenchDispatchKind.ServerFrame,
    frame: {
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: worktreeId,
      seq: 1,
      kind: TerminalServerFrameKind.Output,
      payload: { data: "hello" },
    },
  };
}

function toGapAction(
  channel: WorkbenchChannel,
  channelId: string | null,
): WorkbenchDispatch {
  return {
    kind: WorkbenchDispatchKind.ServerFrame,
    frame: {
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq: 2,
      kind: ControlServerFrameKind.ReplayGap,
      payload: { channel, channelId },
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchTerminal", () => {
  test("sending open creates the pty", () => {
    expect(
      reduceWorkbenchTerminal(EMPTY_VIEW, {
        kind: WorkbenchDispatchKind.TerminalOpenSent,
        worktreeId: "wt_main",
      }).ptys.wt_main,
    ).toEqual(OPEN_PTY);
  });

  // A re-open is a fresh shell in the same worktree, so nothing the last one
  // died with may survive into it.
  test("opening after an exit clears the exit fields", () => {
    const view: WorkbenchTerminalView = {
      ptys: {
        wt_main: {
          ...OPEN_PTY,
          status: WorkbenchPtyStatus.Exited,
          exitCode: 1,
          signal: null,
          replayGeneration: 3,
        },
      },
    };

    expect(
      reduceWorkbenchTerminal(view, {
        kind: WorkbenchDispatchKind.TerminalOpenSent,
        worktreeId: "wt_main",
      }).ptys.wt_main,
    ).toEqual({ ...OPEN_PTY, replayGeneration: 3 });
  });

  test("requesting a restart returns the pty to idle", () => {
    const view: WorkbenchTerminalView = {
      ptys: {
        wt_main: {
          ...OPEN_PTY,
          status: WorkbenchPtyStatus.Exited,
          exitCode: 1,
        },
      },
    };

    expect(
      reduceWorkbenchTerminal(view, {
        kind: WorkbenchDispatchKind.TerminalRestartRequested,
        worktreeId: "wt_main",
      }).ptys.wt_main,
    ).toEqual({ ...OPEN_PTY, status: WorkbenchPtyStatus.Idle });
  });

  test("the first output frame records unseen output", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, toOutputAction("wt_main")).ptys.wt_main
        ?.hasUnseenOutput,
    ).toBe(true);
  });

  // The assertion that keeps a large `cat` from allocating store state and
  // waking every selector sixty times a second.
  test("a flood of output returns the identical view", () => {
    const seen = reduceWorkbenchTerminal(OPEN_VIEW, toOutputAction("wt_main"));

    expect(reduceWorkbenchTerminal(seen, toOutputAction("wt_main"))).toBe(seen);
  });

  test("output for an unknown worktree never conjures a pty", () => {
    expect(reduceWorkbenchTerminal(OPEN_VIEW, toOutputAction("wt_ghost"))).toBe(
      OPEN_VIEW,
    );
  });

  // Rendered imperatively into xterm by the drawer, so it is not state.
  test("a truncation notice is not state", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: "wt_main",
          seq: 3,
          kind: TerminalServerFrameKind.Truncated,
          payload: { droppedChars: 12 },
        },
      }),
    ).toBe(OPEN_VIEW);
  });

  test("viewing the terminal clears the unseen bit", () => {
    const seen = reduceWorkbenchTerminal(OPEN_VIEW, toOutputAction("wt_main"));

    expect(
      reduceWorkbenchTerminal(seen, {
        kind: WorkbenchDispatchKind.TerminalViewed,
        worktreeId: "wt_main",
      }).ptys.wt_main?.hasUnseenOutput,
    ).toBe(false);
  });

  test("viewing an already-seen terminal is identity", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, {
        kind: WorkbenchDispatchKind.TerminalViewed,
        worktreeId: "wt_main",
      }),
    ).toBe(OPEN_VIEW);
  });

  test("an exit records the code, the signal and the unseen bit", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: "wt_main",
          seq: 4,
          kind: TerminalServerFrameKind.Exit,
          payload: { exitCode: null, signal: "SIGTERM" },
        },
      }).ptys.wt_main,
    ).toEqual({
      ...OPEN_PTY,
      status: WorkbenchPtyStatus.Exited,
      exitCode: null,
      signal: "SIGTERM",
      hasUnseenOutput: true,
    });
  });

  test("a closed frame records why there is no shell", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: "wt_main",
          seq: 5,
          kind: TerminalServerFrameKind.Closed,
          payload: { reason: TerminalClosedReason.NotReady },
        },
      }).ptys.wt_main,
    ).toEqual({
      ...OPEN_PTY,
      status: WorkbenchPtyStatus.Closed,
      closedReason: TerminalClosedReason.NotReady,
    });
  });

  // The PTY is alive and still streaming; only the browser's copy of the
  // scrollback is untrustworthy, so the status is deliberately left alone.
  test("a gap naming this pty advances the generation and leaves the status alone", () => {
    expect(
      reduceWorkbenchTerminal(
        OPEN_VIEW,
        toGapAction(WorkbenchChannel.Terminal, "wt_main"),
      ).ptys.wt_main,
    ).toEqual({ ...OPEN_PTY, replayGeneration: 1 });
  });

  test("a gap naming the control channel is identity", () => {
    expect(
      reduceWorkbenchTerminal(
        OPEN_VIEW,
        toGapAction(WorkbenchChannel.Control, null),
      ),
    ).toBe(OPEN_VIEW);
  });

  test("a gap naming an unknown pty is identity", () => {
    expect(
      reduceWorkbenchTerminal(
        OPEN_VIEW,
        toGapAction(WorkbenchChannel.Terminal, "wt_ghost"),
      ),
    ).toBe(OPEN_VIEW);
  });

  // What makes reconnect re-open with no second code path: the session effect
  // fires on exactly this transition.
  test("a socket close returns every open pty to idle", () => {
    expect(
      reduceWorkbenchTerminal(OPEN_VIEW, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: 1006,
        reason: null,
      }).ptys.wt_main?.status,
    ).toBe(WorkbenchPtyStatus.Idle);
  });

  test("a socket close leaves an exited pty exited", () => {
    const view: WorkbenchTerminalView = {
      ptys: {
        wt_main: {
          ...OPEN_PTY,
          status: WorkbenchPtyStatus.Exited,
          exitCode: 0,
        },
      },
    };

    expect(
      reduceWorkbenchTerminal(view, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: 1006,
        reason: null,
      }),
    ).toBe(view);
  });

  test("a socket close with nothing open is identity", () => {
    expect(
      reduceWorkbenchTerminal(EMPTY_VIEW, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: 1006,
        reason: null,
      }),
    ).toBe(EMPTY_VIEW);
  });
});
