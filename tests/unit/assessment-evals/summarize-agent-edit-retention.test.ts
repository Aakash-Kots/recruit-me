import { createPatch } from "diff";
import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CodeEditOrigin, CodeEditStatus } from "@/lib/enums/harness";
import { summarizeAgentEditRetention } from "@/lib/helpers/assessment-evals/summarize-agent-edit-retention";
import type { AgentEditRetentionRow } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RowInput = {
  origin: CodeEditOrigin;
  before: string;
  after: string;
  minute: number;
  path?: string;
  status?: CodeEditStatus;
  patchTruncated?: boolean;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const AGENT_FILE = "one\ntwo\nthree\n";

/** A ledger row whose patch turns `before` into `after` at `minute`. */
function rowOf({
  origin,
  before,
  after,
  minute,
  path = "src/queue.ts",
  status = CodeEditStatus.Applied,
  patchTruncated = false,
}: RowInput): AgentEditRetentionRow {
  const patch = createPatch(path, before, after);
  return {
    origin,
    status,
    path,
    patch,
    patchTruncated,
    linesAdded: patch.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")).length,
    occurredAt: new Date(Date.UTC(2026, 8, 1, 10, minute)),
  };
}

const AGENT_WRITES = rowOf({ origin: CodeEditOrigin.AgentTool, before: "", after: AGENT_FILE, minute: 0 });

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeAgentEditRetention", () => {
  test("counts every agent line kept when nothing later touches it", () => {
    const summary = summarizeAgentEditRetention({
      rows: [AGENT_WRITES],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({
      keptLines: 3,
      rewrittenLines: 0,
      revertedLines: 0,
      unknownLines: 0,
      humanRowsCaptured: true,
    });
    expect(summary.statusCounts[CodeEditStatus.Applied]).toBe(1);
  });

  test("counts a hand edit replacing an agent line as a rewrite", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        AGENT_WRITES,
        rowOf({ origin: CodeEditOrigin.Human, before: AGENT_FILE, after: "one\nTWO\nthree\n", minute: 5 }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({ keptLines: 2, rewrittenLines: 1, revertedLines: 0 });
  });

  test("counts a hand edit deleting agent lines as a revert", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        AGENT_WRITES,
        rowOf({ origin: CodeEditOrigin.Human, before: AGENT_FILE, after: "one\n", minute: 5 }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({ keptLines: 1, rewrittenLines: 0, revertedLines: 2 });
  });

  test("counts the agent rewriting its own output, and keeps the new lines", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        AGENT_WRITES,
        rowOf({ origin: CodeEditOrigin.AgentTool, before: AGENT_FILE, after: "one\n2\nthree\n", minute: 5 }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({ keptLines: 3, rewrittenLines: 1 });
    expect(summary.statusCounts[CodeEditStatus.Applied]).toBe(2);
  });

  test("walks the rows in time order, whatever order they arrive in", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        rowOf({ origin: CodeEditOrigin.Human, before: AGENT_FILE, after: "one\n", minute: 5 }),
        AGENT_WRITES,
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({ keptLines: 1, revertedLines: 2 });
  });

  test("puts a truncated or sensitive agent edit under unknown", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        rowOf({ origin: CodeEditOrigin.AgentTool, before: "", after: AGENT_FILE, minute: 0, patchTruncated: true }),
        rowOf({ origin: CodeEditOrigin.AgentTool, before: "", after: "SECRET=1\n", minute: 1, path: ".env" }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary).toMatchObject({ keptLines: 0, unknownLines: 4 });
  });

  test("matches a repo-root path against the hook-relative one", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        rowOf({ origin: CodeEditOrigin.AgentTool, before: "", after: AGENT_FILE, minute: 0, path: "queue.ts" }),
        rowOf({ origin: CodeEditOrigin.Human, before: AGENT_FILE, after: "one\n", minute: 5, path: "pkg/queue.ts" }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(summary.revertedLines).toBe(2);
  });

  test("ignores rejected edits and counts them by status", () => {
    const summary = summarizeAgentEditRetention({
      rows: [
        rowOf({
          origin: CodeEditOrigin.AgentTool,
          before: "",
          after: AGENT_FILE,
          minute: 0,
          status: CodeEditStatus.Rejected,
        }),
      ],
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });

    expect(summary.keptLines).toBe(0);
    expect(summary.statusCounts[CodeEditStatus.Rejected]).toBe(1);
    expect(summary.humanRowsCaptured).toBe(false);
  });
});
