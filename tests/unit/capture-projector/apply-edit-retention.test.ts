import { createPatch } from "diff";
import { describe, expect, test } from "vitest";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import {
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { applyEditRetention } from "@/lib/helpers/capture-projector/apply-edit-retention";
import type { ProjectedCodeChangeRow } from "@/lib/types/capture";
import { atOffset, TEST_SCOPE_ID } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ChangeInput = {
  id: string;
  origin: CodeChangeOrigin;
  before: string;
  after: string;
  minute: number;
  path?: string;
  status?: CodeChangeStatus;
  patchTruncated?: boolean;
};

type Retention = Pick<
  ProjectedCodeChangeRow,
  "keptLines" | "rewrittenLines" | "revertedLines"
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AGENT_FILE = "one\ntwo\nthree\n";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A code change whose patch turns `before` into `after` at `minute`. */
function changeOf({
  id,
  origin,
  before,
  after,
  minute,
  path = "src/queue.ts",
  status = CodeChangeStatus.Applied,
  patchTruncated = false,
}: ChangeInput): ProjectedCodeChangeRow {
  const patch = createPatch(path, before, after);
  return {
    id,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    origin,
    attributionBasis:
      origin === CodeChangeOrigin.AgentTool
        ? CodeChangeAttributionBasis.EditHook
        : CodeChangeAttributionBasis.NoAgentWriter,
    candidateSpanIds: null,
    status,
    path,
    turnId: null,
    spanId: null,
    sessionId: null,
    patch,
    proposedPatch: null,
    patchTruncated,
    beforeContent: null,
    afterContent: null,
    linesAdded: patch
      .split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
      .length,
    linesRemoved: 0,
    keptLines: null,
    rewrittenLines: null,
    revertedLines: null,
    proposedAt: null,
    resolvedAt: atOffset(minute * 60_000),
  };
}

function toRetentionById(
  changes: readonly ProjectedCodeChangeRow[],
): Record<string, Retention> {
  return Object.fromEntries(
    changes.map(({ id, keptLines, rewrittenLines, revertedLines }) => [
      id,
      { keptLines, rewrittenLines, revertedLines },
    ]),
  );
}

const AGENT_WRITES = changeOf({
  id: "agent-writes",
  origin: CodeChangeOrigin.AgentTool,
  before: "",
  after: AGENT_FILE,
  minute: 0,
});

const UNSTAMPED: Retention = {
  keptLines: null,
  rewrittenLines: null,
  revertedLines: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("applyEditRetention", () => {
  test("every agent line is kept when nothing later touches it", () => {
    expect(toRetentionById(applyEditRetention([AGENT_WRITES]))).toEqual({
      "agent-writes": { keptLines: 3, rewrittenLines: 0, revertedLines: 0 },
    });
  });

  test("a hand edit replacing an agent line is a rewrite of that change", () => {
    const retained = applyEditRetention([
      AGENT_WRITES,
      changeOf({
        id: "human",
        origin: CodeChangeOrigin.Human,
        before: AGENT_FILE,
        after: "one\nTWO\nthree\n",
        minute: 5,
      }),
    ]);
    expect(toRetentionById(retained)).toEqual({
      "agent-writes": { keptLines: 2, rewrittenLines: 1, revertedLines: 0 },
      human: UNSTAMPED,
    });
  });

  test("a hand edit deleting agent lines is a revert", () => {
    const retained = applyEditRetention([
      AGENT_WRITES,
      changeOf({
        id: "human",
        origin: CodeChangeOrigin.Human,
        before: AGENT_FILE,
        after: "one\n",
        minute: 5,
      }),
    ]);
    expect(toRetentionById(retained)["agent-writes"]).toEqual({
      keptLines: 1,
      rewrittenLines: 0,
      revertedLines: 2,
    });
  });

  test("the agent rewriting its own output charges the first change and keeps the second", () => {
    const retained = applyEditRetention([
      AGENT_WRITES,
      changeOf({
        id: "agent-rewrites",
        origin: CodeChangeOrigin.AgentTool,
        before: AGENT_FILE,
        after: "one\n2\nthree\n",
        minute: 5,
      }),
    ]);
    expect(toRetentionById(retained)).toEqual({
      "agent-writes": { keptLines: 2, rewrittenLines: 1, revertedLines: 0 },
      "agent-rewrites": { keptLines: 1, rewrittenLines: 0, revertedLines: 0 },
    });
  });

  test("changes are walked in time order, whatever order they arrive in", () => {
    const retained = applyEditRetention([
      changeOf({
        id: "human",
        origin: CodeChangeOrigin.Human,
        before: AGENT_FILE,
        after: "one\n",
        minute: 5,
      }),
      AGENT_WRITES,
    ]);
    expect(retained.map(({ id }) => id)).toEqual(["human", "agent-writes"]);
    expect(toRetentionById(retained)["agent-writes"]).toEqual({
      keptLines: 1,
      rewrittenLines: 0,
      revertedLines: 2,
    });
  });

  test("a truncated or sensitive agent change stays unknown", () => {
    const retained = applyEditRetention([
      changeOf({
        id: "truncated",
        origin: CodeChangeOrigin.AgentTool,
        before: "",
        after: AGENT_FILE,
        minute: 0,
        patchTruncated: true,
      }),
      changeOf({
        id: "sensitive",
        origin: CodeChangeOrigin.AgentTool,
        before: "",
        after: "SECRET=1\n",
        minute: 1,
        path: ".env",
      }),
    ]);
    expect(toRetentionById(retained)).toEqual({
      truncated: UNSTAMPED,
      sensitive: UNSTAMPED,
    });
  });

  test("a repo-root path matches the hook-relative one", () => {
    const retained = applyEditRetention([
      changeOf({
        id: "agent-writes",
        origin: CodeChangeOrigin.AgentTool,
        before: "",
        after: AGENT_FILE,
        minute: 0,
        path: "queue.ts",
      }),
      changeOf({
        id: "human",
        origin: CodeChangeOrigin.Human,
        before: AGENT_FILE,
        after: "one\n",
        minute: 5,
        path: "pkg/queue.ts",
      }),
    ]);
    expect(toRetentionById(retained)["agent-writes"]?.revertedLines).toBe(2);
  });

  test("a rejected change is never stamped", () => {
    const retained = applyEditRetention([
      changeOf({
        id: "rejected",
        origin: CodeChangeOrigin.AgentTool,
        before: "",
        after: AGENT_FILE,
        minute: 0,
        status: CodeChangeStatus.Rejected,
      }),
    ]);
    expect(toRetentionById(retained)).toEqual({ rejected: UNSTAMPED });
  });
});
