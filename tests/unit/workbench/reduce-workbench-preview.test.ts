import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  PreviewBindScope,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchPreview } from "@/lib/helpers/workbench/reduce-workbench-preview";
import type { ListeningPort } from "@/lib/schemas";
import type { WorkbenchPreviewView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PORT: ListeningPort = {
  port: 3000,
  bindScope: PreviewBindScope.AllInterfaces,
  processName: "next-server",
  worktreeId: "wt_main",
  openedAt: 1_000,
  previewPort: 44_321,
};

const PREVIEW_WITH_PORT: WorkbenchPreviewView = {
  ports: [PORT],
  originTemplate: "https://{port}-sandbox123.e2b.app",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchPreview", () => {
  // The frame carries the whole listening set, so the reducer swaps the list in
  // rather than merging, and leaves the origin template untouched.
  test("a Control/Ports frame replaces the port list wholesale", () => {
    const next = reduceWorkbenchPreview(
      { ports: [], originTemplate: PREVIEW_WITH_PORT.originTemplate },
      {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 1,
          kind: ControlServerFrameKind.Ports,
          payload: { ports: [PORT] },
        },
      },
    );

    expect(next.ports).toEqual([PORT]);
    expect(next.originTemplate).toBe(PREVIEW_WITH_PORT.originTemplate);
  });

  // A dead socket must never leave a stale server showing as running, but the
  // template outlives the socket so a reconnect can relink without a re-mint.
  test("a closed socket clears the ports but keeps the origin template", () => {
    const next = reduceWorkbenchPreview(PREVIEW_WITH_PORT, {
      kind: WorkbenchDispatchKind.SocketClosed,
      code: 1006,
      reason: null,
    });

    expect(next.ports).toEqual([]);
    expect(next.originTemplate).toBe(PREVIEW_WITH_PORT.originTemplate);
  });

  // A Control frame that is not a ports frame belongs to another slice.
  test("a non-ports Control frame returns the same preview by reference", () => {
    const next = reduceWorkbenchPreview(PREVIEW_WITH_PORT, {
      kind: WorkbenchDispatchKind.ServerFrame,
      frame: {
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq: 2,
        kind: ControlServerFrameKind.WorktreeSafety,
        payload: { safety: [] },
      },
    });

    expect(next).toBe(PREVIEW_WITH_PORT);
  });

  test("an unrelated dispatch returns the same preview by reference", () => {
    const next = reduceWorkbenchPreview(PREVIEW_WITH_PORT, {
      kind: WorkbenchDispatchKind.WorktreeActivated,
      worktreeId: "wt_spike",
    });

    expect(next).toBe(PREVIEW_WITH_PORT);
  });
});
