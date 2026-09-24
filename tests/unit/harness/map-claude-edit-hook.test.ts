import { describe, expect, test } from "vitest";
import { HARNESS_CODE_EDIT_PATCH_MAX_CHARS } from "@/lib/constants/harness";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeHookEventName, CodeEditStatus } from "@/lib/enums/harness";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { mapClaudeEditHook } from "@/lib/helpers/harness/map-claude-edit-hook";
import type { ClaudeHookEvent } from "@/lib/schemas";
import {
  postToolUseEditAppliedFixture,
  postToolUseFailureEditFixture,
  postToolUseFailureFixture,
  postToolUseNotebookEditFixture,
  postToolUseWriteCreateFixture,
  postToolUseWriteUpdateFixture,
  preToolUseEditFixture,
  preToolUseSubagentEditFixture,
} from "./claude-hook-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-09-23T10:00:00.000Z");
const CWD = "/home/candidate/assessment-clone";
const GREET_BEFORE =
  'export function greet(name: string) {\n  return "hello " + name;\n}\n\nexport const LABEL = "hello";\nexport const OTHER = "hello";\n';
const GREET_AFTER =
  'export function greet(name: string) {\n  return "hi " + name;\n}\n\nexport const LABEL = "hello";\nexport const OTHER = "hello";\n';

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function mapAtV6(event: ClaudeHookEvent) {
  return mapClaudeEditHook({
    event,
    receivedAt: RECEIVED_AT,
    disclosureVersion: AssessmentDisclosureVersion.V6,
  });
}

/** The applied Edit fixture with its reported result fields overridden. */
function withEditResponse(overrides: Record<string, unknown>): ClaudeHookEvent {
  if (postToolUseEditAppliedFixture.hook_event_name !== ClaudeHookEventName.PostToolUse) {
    throw new Error("expected a PostToolUse fixture");
  }
  const { tool_response: toolResponse } = postToolUseEditAppliedFixture;
  return {
    ...postToolUseEditAppliedFixture,
    tool_response: {
      ...(typeof toolResponse === "object" ? toolResponse : {}),
      ...overrides,
    },
  };
}

/** A PostToolUse Write of the given content to a fresh file at the given path. */
function writeCreate(path: string, content: string): ClaudeHookEvent {
  return {
    ...postToolUseWriteCreateFixture,
    tool_input: { file_path: `${CWD}/${path}`, content },
    tool_response: {
      type: "create",
      filePath: `${CWD}/${path}`,
      content,
      structuredPatch: [],
      originalFile: null,
      userModified: false,
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mapClaudeEditHook", () => {
  test("a PreToolUse records a proposal diffed from the tool input alone", async () => {
    const edit = await mapAtV6(preToolUseEditFixture);

    expect(edit).toMatchObject({
      status: CodeEditStatus.Proposed,
      toolName: "Edit",
      path: "src/greet.ts",
      proposedAt: RECEIVED_AT,
      resolvedAt: null,
      beforeSha256: null,
      afterSha256: null,
      linesAdded: 1,
      linesRemoved: 1,
    });
    expect(edit?.patch).toBe(
      '--- a/src/greet.ts\n+++ b/src/greet.ts\n@@ -1,1 +1,1 @@\n-  return "hello " + name;\n+  return "hi " + name;\n',
    );
  });

  test("an applied Edit stores Claude Code's own hunks and the file hashes", async () => {
    const edit = await mapAtV6(postToolUseEditAppliedFixture);

    expect(edit).toMatchObject({
      status: CodeEditStatus.Applied,
      proposedAt: null,
      resolvedAt: RECEIVED_AT,
      proposedPatch: null,
      patchTruncated: false,
    });
    expect(edit?.patch).toBe(
      '--- a/src/greet.ts\n+++ b/src/greet.ts\n@@ -1,5 +1,5 @@\n export function greet(name: string) {\n-  return "hello " + name;\n+  return "hi " + name;\n }\n \n export const LABEL = "hello";\n',
    );
    expect(edit?.beforeSha256).toBe(await toSha256Hex(GREET_BEFORE));
    expect(edit?.afterSha256).toBe(await toSha256Hex(GREET_AFTER));
  });

  test("a proposal and its outcome share one ledger id", async () => {
    const proposed = await mapAtV6(preToolUseEditFixture);
    const applied = await mapAtV6(postToolUseEditAppliedFixture);

    expect(proposed?.clientEditId).toBe(applied?.clientEditId);
    expect(proposed?.clientEditId).not.toBe(
      (await mapAtV6(postToolUseWriteUpdateFixture))?.clientEditId,
    );
  });

  test("an edit the candidate changed is modified and keeps the agent's proposal", async () => {
    const edit = await mapAtV6(withEditResponse({ userModified: true }));

    expect(edit?.status).toBe(CodeEditStatus.Modified);
    expect(edit?.proposedPatch).toBe((await mapAtV6(preToolUseEditFixture))?.patch);
  });

  test("a result without the reported file text falls back to the proposal", async () => {
    const edit = await mapAtV6(
      withEditResponse({ originalFile: undefined, structuredPatch: undefined }),
    );

    expect(edit?.status).toBe(CodeEditStatus.Applied);
    expect(edit?.patch).toBe((await mapAtV6(preToolUseEditFixture))?.patch);
    expect(edit?.beforeSha256).toBeNull();
    expect(edit?.afterSha256).toBeNull();
  });

  test("a Write that creates a file diffs against /dev/null", async () => {
    const edit = await mapAtV6(postToolUseWriteCreateFixture);

    expect(edit?.patch).toBe(
      "--- /dev/null\n+++ b/src/created.txt\n@@ -0,0 +1,2 @@\n+alpha\n+beta\n",
    );
    expect(edit?.beforeSha256).toBeNull();
    expect(edit?.afterSha256).toBe(await toSha256Hex("alpha\nbeta\n"));
    expect(edit).toMatchObject({ linesAdded: 2, linesRemoved: 0 });
  });

  test("a Write that overwrites a file hashes both sides", async () => {
    const edit = await mapAtV6(postToolUseWriteUpdateFixture);

    expect(edit?.patch).toBe(
      "--- a/src/overwrite.txt\n+++ b/src/overwrite.txt\n@@ -1,1 +1,1 @@\n-old contents\n+new contents\n",
    );
    expect(edit?.beforeSha256).toBe(await toSha256Hex("old contents\n"));
    expect(edit?.afterSha256).toBe(await toSha256Hex("new contents\n"));
  });

  test("a NotebookEdit reads notebook_path and diffs the whole file", async () => {
    const edit = await mapAtV6(postToolUseNotebookEditFixture);

    expect(edit?.path).toBe("src/nb.ipynb");
    expect(edit?.toolName).toBe("NotebookEdit");
    expect(edit?.patch).toContain('+   "source": "x = 2"');
    expect(edit?.beforeSha256).not.toBeNull();
    expect(edit?.afterSha256).not.toBeNull();
  });

  test("a failed edit records its proposal as failed", async () => {
    const edit = await mapAtV6(postToolUseFailureEditFixture);

    expect(edit).toMatchObject({
      status: CodeEditStatus.Failed,
      path: "src/ro/locked.txt",
      resolvedAt: RECEIVED_AT,
      linesAdded: 1,
      linesRemoved: 1,
    });
  });

  test("a sub-agent's edit maps like any other, keyed by its own tool use", async () => {
    const edit = await mapAtV6(preToolUseSubagentEditFixture);

    expect(edit).toMatchObject({
      status: CodeEditStatus.Proposed,
      path: "src/overwrite.txt",
      promptId: "prompt_01H8XABCDEF",
    });
  });

  test("an edit to a credential file keeps its size but drops its text and hashes", async () => {
    const edit = await mapAtV6(writeCreate(".env", "API_KEY=abc\nOTHER=def\n"));

    expect(edit).toMatchObject({
      path: ".env",
      patch: "",
      proposedPatch: null,
      beforeSha256: null,
      afterSha256: null,
      linesAdded: 2,
    });
  });

  test("secrets are redacted out of the stored patch", async () => {
    const secret = "AKIAABCDEFGHIJKLMNOP";
    const edit = await mapAtV6(writeCreate("src/config.ts", `const key = "${secret}";\n`));

    expect(edit?.patch).not.toContain(secret);
    expect(edit?.patch).toContain(WORKBENCH_REDACTED_SECRET);
  });

  test("an oversized patch is cut at a line boundary and flagged", async () => {
    const lineCount = Math.ceil(HARNESS_CODE_EDIT_PATCH_MAX_CHARS / 50);
    const content = `${"x".repeat(99)}\n`.repeat(lineCount);
    const edit = await mapAtV6(writeCreate("src/big.txt", content));

    expect(edit?.patchTruncated).toBe(true);
    expect(edit?.patch.length).toBeLessThanOrEqual(HARNESS_CODE_EDIT_PATCH_MAX_CHARS);
    expect(edit?.patch.endsWith("\n")).toBe(true);
    expect(edit?.linesAdded).toBe(lineCount);
  });

  test("nothing is recorded below disclosure V6", async () => {
    const edit = await mapClaudeEditHook({
      event: postToolUseEditAppliedFixture,
      receivedAt: RECEIVED_AT,
      disclosureVersion: AssessmentDisclosureVersion.V5,
    });

    expect(edit).toBeNull();
  });

  test("an edit outside the working directory is dropped", async () => {
    const edit = await mapAtV6({
      ...preToolUseEditFixture,
      tool_input: { file_path: "/etc/hosts", old_string: "a", new_string: "b" },
    });

    expect(edit).toBeNull();
  });

  test("a non-edit tool, a hook without a tool use id, and a non-tool hook are ignored", async () => {
    expect(await mapAtV6(postToolUseFailureFixture)).toBeNull();
    expect(
      await mapAtV6({ ...preToolUseEditFixture, tool_use_id: undefined }),
    ).toBeNull();
    expect(
      await mapAtV6({
        hook_event_name: ClaudeHookEventName.Stop,
        session_id: "session",
        cwd: CWD,
      }),
    ).toBeNull();
  });
});
