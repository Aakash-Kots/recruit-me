import { describe, expect, test } from "vitest";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toHarnessClientEventId", () => {
  test("a keyed hook derives the same id on every call", async () => {
    const key = {
      sessionId: "sess-1",
      hookEventName: ClaudeHookEventName.PostToolUse,
      discriminator: "toolu_abc",
    };

    const first = await toHarnessClientEventId(key);
    const second = await toHarnessClientEventId(key);

    expect(first).toMatch(UUID_PATTERN);
    expect(first).toBe(second);
  });

  test("a different natural key derives a different id", async () => {
    const base = {
      sessionId: "sess-1",
      hookEventName: ClaudeHookEventName.PostToolUse,
    };

    const a = await toHarnessClientEventId({ ...base, discriminator: "toolu_a" });
    const b = await toHarnessClientEventId({ ...base, discriminator: "toolu_b" });

    expect(a).not.toBe(b);
  });

  test("the same key under a different session derives a different id", async () => {
    const a = await toHarnessClientEventId({
      sessionId: "sess-1",
      hookEventName: ClaudeHookEventName.Stop,
      discriminator: "prompt-1",
    });
    const b = await toHarnessClientEventId({
      sessionId: "sess-2",
      hookEventName: ClaudeHookEventName.Stop,
      discriminator: "prompt-1",
    });

    expect(a).not.toBe(b);
  });

  test("an unkeyed hook gets a fresh random id each call", async () => {
    const key = {
      sessionId: "sess-1",
      hookEventName: ClaudeHookEventName.SessionStart,
      discriminator: null,
    };

    const first = await toHarnessClientEventId(key);
    const second = await toHarnessClientEventId(key);

    expect(first).toMatch(UUID_PATTERN);
    expect(first).not.toBe(second);
  });
});
