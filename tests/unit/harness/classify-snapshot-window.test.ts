import { describe, expect, test } from "vitest";
import { CodeEditOrigin, SnapshotBoundary } from "@/lib/enums/harness";
import { classifySnapshotWindow } from "@/lib/helpers/harness/classify-snapshot-window";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("classifySnapshotWindow", () => {
  test.each([
    [SnapshotBoundary.Stop, SnapshotBoundary.Prompt, CodeEditOrigin.Human],
    [SnapshotBoundary.None, SnapshotBoundary.Prompt, CodeEditOrigin.Human],
    [SnapshotBoundary.Prompt, SnapshotBoundary.Stop, CodeEditOrigin.AgentShell],
    [SnapshotBoundary.None, SnapshotBoundary.Stop, CodeEditOrigin.AgentShell],
    // An interrupted turn never fired Stop, so its window runs prompt to prompt.
    [SnapshotBoundary.Prompt, SnapshotBoundary.Prompt, CodeEditOrigin.AgentShell],
    [SnapshotBoundary.Stop, SnapshotBoundary.Stop, CodeEditOrigin.AgentShell],
  ])("%s to %s is %s", (prevBoundary, boundary, origin) => {
    expect(classifySnapshotWindow({ boundary, prevBoundary })).toBe(origin);
  });
});
