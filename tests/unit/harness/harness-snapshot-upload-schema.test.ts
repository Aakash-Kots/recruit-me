import { describe, expect, test } from "vitest";
import { SnapshotBoundary } from "@/lib/enums/harness";
import { harnessSnapshotUploadSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FORM = {
  event: JSON.stringify({
    session_id: "session-1",
    hook_event_name: "UserPromptSubmit",
    prompt: "hello",
  }),
  boundary: "prompt",
  tree: "a".repeat(40),
  worktreeKey: "b".repeat(64),
  worktreeRootName: "repo",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("harnessSnapshotUploadSchema", () => {
  test("parses the event JSON and fills the optional flags", () => {
    const parsed = harnessSnapshotUploadSchema.parse(FORM);

    expect(parsed.event.session_id).toBe("session-1");
    expect(parsed.manifest).toBeUndefined();
    expect(parsed).toMatchObject({
      blob: [],
      openedByBoundary: SnapshotBoundary.None,
      headMoved: false,
      filesTruncated: false,
    });
    expect(parsed.openedBySessionId).toBeUndefined();
    expect(parsed.openedByHookKey).toBeUndefined();
  });

  test("reads the script's - placeholder as an absent opener field", () => {
    const parsed = harnessSnapshotUploadSchema.parse({
      ...FORM,
      boundary: SnapshotBoundary.ToolPost,
      openedByBoundary: SnapshotBoundary.ToolPre,
      openedBySessionId: "session-1",
      openedByHookKey: "-",
    });

    expect(parsed).toMatchObject({
      boundary: SnapshotBoundary.ToolPost,
      openedByBoundary: SnapshotBoundary.ToolPre,
      openedBySessionId: "session-1",
    });
    expect(parsed.openedByHookKey).toBeUndefined();
  });

  test("reads one blob part or many as a list", () => {
    const first = new File(["a"], "1".repeat(40));
    const second = new File(["b"], "2".repeat(40));

    expect(
      harnessSnapshotUploadSchema.parse({ ...FORM, blob: first }).blob,
    ).toEqual([first]);
    expect(
      harnessSnapshotUploadSchema.parse({ ...FORM, blob: [first, second] })
        .blob,
    ).toEqual([first, second]);
  });

  test("reads the script's 1/0 flags as booleans", () => {
    const parsed = harnessSnapshotUploadSchema.parse({
      ...FORM,
      headMoved: "1",
      filesTruncated: "0",
    });

    expect(parsed).toMatchObject({ headMoved: true, filesTruncated: false });
  });

  test("rejects an event that is not JSON rather than throwing", () => {
    expect(
      harnessSnapshotUploadSchema.safeParse({ ...FORM, event: "{not json" })
        .success,
    ).toBe(false);
  });

  test("rejects none as the boundary a snapshot was taken at", () => {
    expect(
      harnessSnapshotUploadSchema.safeParse({ ...FORM, boundary: "none" })
        .success,
    ).toBe(false);
  });
});
