import { describe, expect, test } from "vitest";
import { HARNESS_CODE_EDIT_PATCH_MAX_CHARS } from "@/lib/constants/harness";
import { CodeEditOrigin } from "@/lib/enums/harness";
import { toSnapshotCodeEdits } from "@/lib/helpers/harness/to-snapshot-code-edits";
import type { UnexplainedFileDiff } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const APP_FILE: UnexplainedFileDiff = {
  path: "src/app.ts",
  previousPath: null,
  hunks: [
    {
      oldStart: 1,
      oldLines: 1,
      newStart: 1,
      newLines: 1,
      lines: ["-export const one = 1;", "+export const one = 11;"],
    },
  ],
  linesAdded: 1,
  linesRemoved: 1,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toSnapshotCodeEdits", () => {
  test("stores each file as the same headers-only patch an agent-tool row has", async () => {
    const [edit] = await toSnapshotCodeEdits({
      files: [APP_FILE],
      origin: CodeEditOrigin.Human,
      windowKey: "window",
    });

    expect(edit).toMatchObject({
      origin: CodeEditOrigin.Human,
      path: "src/app.ts",
      patch: [
        "--- src/app.ts",
        "+++ src/app.ts",
        "@@ -1,1 +1,1 @@",
        "-export const one = 1;",
        "+export const one = 11;",
        "",
      ].join("\n"),
      patchTruncated: false,
      linesAdded: 1,
      linesRemoved: 1,
    });
  });

  test("derives the same row id for a redelivered window and a new one otherwise", async () => {
    const toId = async (windowKey: string, path: string) =>
      (
        await toSnapshotCodeEdits({
          files: [{ ...APP_FILE, path }],
          origin: CodeEditOrigin.AgentShell,
          windowKey,
        })
      )[0]?.clientEditId;

    expect(await toId("window", "a.ts")).toBe(await toId("window", "a.ts"));
    expect(await toId("window", "a.ts")).not.toBe(await toId("window", "b.ts"));
    expect(await toId("window", "a.ts")).not.toBe(await toId("other", "a.ts"));
  });

  test("caps an oversized file at a line boundary and flags it", async () => {
    const line = `+${"x".repeat(99)}`;
    const lines = Array.from(
      { length: HARNESS_CODE_EDIT_PATCH_MAX_CHARS / 100 + 10 },
      () => line,
    );
    const [edit] = await toSnapshotCodeEdits({
      files: [
        {
          path: "big.ts",
          previousPath: null,
          hunks: [
            { oldStart: 0, oldLines: 0, newStart: 1, newLines: lines.length, lines },
          ],
          linesAdded: lines.length,
          linesRemoved: 0,
        },
      ],
      origin: CodeEditOrigin.AgentShell,
      windowKey: "window",
    });

    expect(edit?.patchTruncated).toBe(true);
    expect(edit?.patch.length).toBeLessThanOrEqual(HARNESS_CODE_EDIT_PATCH_MAX_CHARS);
    expect(edit?.patch.endsWith("\n")).toBe(true);
  });
});
