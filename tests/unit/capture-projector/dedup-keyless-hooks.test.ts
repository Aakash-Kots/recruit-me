import { describe, expect, test } from "vitest";
import { dedupKeylessHooks } from "@/lib/helpers/capture-projector/dedup-keyless-hooks";
import {
  permissionRequestFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { toProjectedHookEvents } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("dedupKeylessHooks", () => {
  test("an identical keyless hook inside the window is dropped", async () => {
    const events = await toProjectedHookEvents([
      { event: permissionRequestFixture, atMs: 0 },
      { event: permissionRequestFixture, atMs: 200 },
    ]);
    expect(dedupKeylessHooks(events)).toEqual([events[0]]);
  });

  test("an identical keyless hook past the window is kept", async () => {
    const events = await toProjectedHookEvents([
      { event: permissionRequestFixture, atMs: 0 },
      { event: permissionRequestFixture, atMs: 2_000 },
    ]);
    expect(dedupKeylessHooks(events)).toEqual(events);
  });

  test("keyless hooks with different payloads are both kept", async () => {
    const events = await toProjectedHookEvents([
      { event: permissionRequestFixture, atMs: 0 },
      {
        event: { ...permissionRequestFixture, tool_input: { command: "ls" } },
        atMs: 200,
      },
    ]);
    expect(dedupKeylessHooks(events)).toEqual(events);
  });

  test("keyed hooks are never deduped here", async () => {
    const events = await toProjectedHookEvents([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: userPromptSubmitFixture, atMs: 200, blocked: true },
    ]);
    expect(dedupKeylessHooks(events)).toEqual(events);
  });
});
