import { describe, expect, test } from "vitest";
import { WorkbenchChannel } from "@/lib/enums/workbench";
import { toWorkbenchChannelKey } from "@/lib/helpers/workbench/to-workbench-channel-key";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toWorkbenchChannelKey", () => {
  test("the single-instance channel keys on its name alone", () => {
    expect(
      toWorkbenchChannelKey({
        channel: WorkbenchChannel.Control,
        channelId: null,
      }),
    ).toBe("control");
  });

  test("a parameterised channel keys on its name and its id", () => {
    expect(
      toWorkbenchChannelKey({
        channel: WorkbenchChannel.Terminal,
        channelId: "pty_1",
      }),
    ).toBe("terminal:pty_1");
  });

  test("two ids on one channel never collide", () => {
    expect(
      toWorkbenchChannelKey({
        channel: WorkbenchChannel.Terminal,
        channelId: "pty_1",
      }),
    ).not.toBe(
      toWorkbenchChannelKey({
        channel: WorkbenchChannel.Terminal,
        channelId: "pty_2",
      }),
    );
  });
});
