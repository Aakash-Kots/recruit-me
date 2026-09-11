import { describe, expect, test } from "vitest";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_WS_CLOSE_FORBIDDEN,
  WORKBENCH_WS_CLOSE_UNAUTHORIZED,
} from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  TerminalServerFrameKind,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchConnection } from "@/lib/helpers/workbench/reduce-workbench-connection";
import type { WorkbenchConnection } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IDLE_CONNECTION: WorkbenchConnection = {
  sandboxStatus: null,
  daemonUrl: null,
  socketStatus: WorkbenchConnectionStatus.Idle,
  lastErrorMessage: null,
  reconnectAttempt: 0,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchConnection", () => {
  test("a first connect is connecting and a later one is reconnecting", () => {
    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
        kind: WorkbenchDispatchKind.SocketConnecting,
        attempt: 0,
      }).socketStatus,
    ).toBe(WorkbenchConnectionStatus.Connecting);

    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
        kind: WorkbenchDispatchKind.SocketConnecting,
        attempt: 2,
      }).socketStatus,
    ).toBe(WorkbenchConnectionStatus.Reconnecting);
  });

  test("opening clears the last failure and the backoff", () => {
    const connection = reduceWorkbenchConnection(
      {
        ...IDLE_CONNECTION,
        lastErrorMessage: "The workbench stopped responding",
        reconnectAttempt: 4,
      },
      { kind: WorkbenchDispatchKind.SocketOpened },
    );

    expect(connection).toMatchObject({
      socketStatus: WorkbenchConnectionStatus.Connected,
      lastErrorMessage: null,
      reconnectAttempt: 0,
    });
  });

  // The one close the client must never retry, so it is the one that ends here.
  test("a forbidden close fails rather than reconnects", () => {
    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: WORKBENCH_WS_CLOSE_FORBIDDEN,
        reason: null,
      }).socketStatus,
    ).toBe(WorkbenchConnectionStatus.Failed);
  });

  test("a close with no reason falls back to the message for its code", () => {
    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
        kind: WorkbenchDispatchKind.SocketClosed,
        code: WORKBENCH_WS_CLOSE_UNAUTHORIZED,
        reason: null,
      }),
    ).toMatchObject({
      socketStatus: WorkbenchConnectionStatus.Reconnecting,
      lastErrorMessage: "The workbench connection expired",
    });
  });

  test("an error frame surfaces its message", () => {
    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 0,
          kind: ControlServerFrameKind.Error,
          payload: {
            requestId: null,
            code: "MALFORMED_FRAME",
            message: "The frame could not be read",
          },
        },
      }).lastErrorMessage,
    ).toBe("The frame could not be read");
  });

  // Reference identity, because this reducer's `ServerFrame` case is not last
  // in its switch: a missing terminal arm would fall through and compile.
  test("a terminal frame leaves the connection untouched", () => {
    expect(
      reduceWorkbenchConnection(IDLE_CONNECTION, {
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
    ).toBe(IDLE_CONNECTION);
  });
});
