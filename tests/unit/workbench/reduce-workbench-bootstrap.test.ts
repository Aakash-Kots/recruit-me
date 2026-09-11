import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  TerminalServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchBootstrap } from "@/lib/helpers/workbench/reduce-workbench-bootstrap";
import type { WorkbenchBootstrapView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLONING: WorkbenchBootstrapView = {
  stage: WorkbenchBootstrapStage.Cloning,
  detail: "octocat/hello-world",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchBootstrap", () => {
  test("a progress frame replaces the stage and its detail", () => {
    expect(
      reduceWorkbenchBootstrap(CLONING, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 1,
          kind: ControlServerFrameKind.BootstrapProgress,
          payload: {
            stage: WorkbenchBootstrapStage.ConfiguringGit,
            detail: "octocat@users.noreply.github.com",
          },
        },
      }),
    ).toEqual({
      stage: WorkbenchBootstrapStage.ConfiguringGit,
      detail: "octocat@users.noreply.github.com",
    });
  });

  // A status frame is what a reconnect lands on, and it carries no detail of
  // its own, so the detail it would otherwise erase is kept when the stage matches.
  test("a status frame for the current stage keeps the detail already shown", () => {
    expect(
      reduceWorkbenchBootstrap(CLONING, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 2,
          kind: ControlServerFrameKind.Status,
          payload: { stage: WorkbenchBootstrapStage.Cloning, worktrees: [] },
        },
      }),
    ).toEqual(CLONING);
  });

  test("a status frame for a later stage drops the stale detail", () => {
    expect(
      reduceWorkbenchBootstrap(CLONING, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 3,
          kind: ControlServerFrameKind.Status,
          payload: { stage: WorkbenchBootstrapStage.Ready, worktrees: [] },
        },
      }),
    ).toEqual({ stage: WorkbenchBootstrapStage.Ready, detail: null });
  });

  test("socket transitions leave the stage alone", () => {
    expect(
      reduceWorkbenchBootstrap(CLONING, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: 1006,
        reason: null,
      }),
    ).toEqual(CLONING);
  });

  // Reference identity, because this reducer's `ServerFrame` case is not last
  // in its switch: a missing terminal arm would fall through and compile.
  test("a terminal frame leaves the bootstrap untouched", () => {
    expect(
      reduceWorkbenchBootstrap(CLONING, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: "wt_main",
          seq: 0,
          kind: TerminalServerFrameKind.Output,
          payload: { data: "hello" },
        },
      }),
    ).toBe(CLONING);
  });
});
