import { describe, expect, test } from "vitest";
import { subtractExplainedHunks } from "@/lib/helpers/harness/subtract-explained-hunks";
import type { SnapshotFileDiff } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toFileDiff(
  path: string,
  hunkLines: string[][],
  previousPath: string | null = null,
): SnapshotFileDiff {
  return {
    path,
    previousPath,
    hunks: hunkLines.map((lines, index) => ({
      oldStart: index * 10 + 1,
      oldLines: lines.filter((line) => !line.startsWith("+")).length,
      newStart: index * 10 + 1,
      newLines: lines.filter((line) => !line.startsWith("-")).length,
      lines,
    })),
  };
}

function toAgentPatch(path: string, lines: string[]): string {
  return [`--- ${path}`, `+++ ${path}`, "@@ -1,1 +1,1 @@", ...lines, ""].join("\n");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("subtractExplainedHunks", () => {
  test("keeps everything when no agent edit landed in the window", () => {
    const file = toFileDiff("src/app.ts", [["-a", "+b", " c"]]);

    expect(subtractExplainedHunks({ files: [file], explainingEdits: [] })).toEqual([
      { ...file, linesAdded: 1, linesRemoved: 1 },
    ]);
  });

  test("drops a file the agent's own edits fully explain", () => {
    const file = toFileDiff("src/app.ts", [["-a", "+b"], ["+c"]]);

    expect(
      subtractExplainedHunks({
        files: [file],
        explainingEdits: [
          { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["-a", "+b"]) },
          { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["+c"]) },
        ],
      }),
    ).toEqual([]);
  });

  test("keeps only the hunks with a change the agent did not make", () => {
    const file = toFileDiff("src/app.ts", [["-a", "+b"], [" x", "+by hand"]]);

    const [result] = subtractExplainedHunks({
      files: [file],
      explainingEdits: [
        { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["-a", "+b"]) },
      ],
    });

    expect(result?.hunks.map((hunk) => hunk.lines)).toEqual([[" x", "+by hand"]]);
    expect(result).toMatchObject({ linesAdded: 1, linesRemoved: 0 });
  });

  test("keeps a partly explained hunk whole but counts only what is left", () => {
    const file = toFileDiff("src/app.ts", [["+agent line", "+hand line", "-gone"]]);

    const [result] = subtractExplainedHunks({
      files: [file],
      explainingEdits: [
        { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["+agent line"]) },
      ],
    });

    expect(result?.hunks).toEqual(file.hunks);
    expect(result).toMatchObject({ linesAdded: 1, linesRemoved: 1 });
  });

  test("a line the agent wrote once explains only one copy of it", () => {
    const file = toFileDiff("src/app.ts", [["+}"], ["+}"]]);

    const [result] = subtractExplainedHunks({
      files: [file],
      explainingEdits: [
        { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["+}"]) },
      ],
    });

    expect(result?.hunks).toHaveLength(1);
    expect(result).toMatchObject({ linesAdded: 1, linesRemoved: 0 });
  });

  test("matches an agent edit to a file the shell then renamed", () => {
    const file = toFileDiff("src/renamed.ts", [["-a", "+b"]], "src/original.ts");

    expect(
      subtractExplainedHunks({
        files: [file],
        explainingEdits: [
          {
            path: "src/original.ts",
            patch: toAgentPatch("src/original.ts", ["-a", "+b"]),
          },
        ],
      }),
    ).toEqual([]);
  });

  test("matches an agent path relative to a working directory below the root", () => {
    const file = toFileDiff("packages/web/app.ts", [["+b"]]);

    expect(
      subtractExplainedHunks({
        files: [file],
        explainingEdits: [{ path: "app.ts", patch: toAgentPatch("app.ts", ["+b"]) }],
      }),
    ).toEqual([]);
  });

  test("never lets one file's agent edits explain another file", () => {
    const file = toFileDiff("src/other.ts", [["+b"]]);

    expect(
      subtractExplainedHunks({
        files: [file],
        explainingEdits: [
          { path: "src/app.ts", patch: toAgentPatch("src/app.ts", ["+b"]) },
        ],
      }),
    ).toHaveLength(1);
  });

  test("ignores an agent patch's file headers", () => {
    const file = toFileDiff("src/app.ts", [["+++ src/app.ts"]]);

    expect(
      subtractExplainedHunks({
        files: [file],
        explainingEdits: [
          { path: "src/app.ts", patch: toAgentPatch("src/app.ts", [" unchanged"]) },
        ],
      }),
    ).toHaveLength(1);
  });
});
