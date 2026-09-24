import { describe, expect, test } from "vitest";
import { CodeEditOrigin, CodeEditStatus } from "@/lib/enums/harness";
import { mergeCodeEdit } from "@/lib/helpers/harness/merge-code-edit";
import type { CodeEditState, CodeEditUpsert } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROPOSED_AT = new Date("2026-09-23T10:00:00.000Z");
const RESOLVED_AT = new Date("2026-09-23T10:00:02.000Z");
const PROPOSAL_PATCH = "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,1 @@\n-old\n+new\n";
const LANDED_PATCH = "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,1 @@\n-old\n+newer\n";

const PROPOSAL: CodeEditUpsert = {
  clientEditId: "edit-1",
  origin: CodeEditOrigin.AgentTool,
  status: CodeEditStatus.Proposed,
  toolUseId: "toolu_1",
  promptId: "prompt_1",
  toolName: "Edit",
  path: "src/a.ts",
  proposedAt: PROPOSED_AT,
  resolvedAt: null,
  beforeSha256: null,
  afterSha256: null,
  patch: PROPOSAL_PATCH,
  proposedPatch: null,
  patchTruncated: false,
  linesAdded: 1,
  linesRemoved: 1,
};

const OUTCOME: CodeEditUpsert = {
  ...PROPOSAL,
  status: CodeEditStatus.Applied,
  proposedAt: null,
  resolvedAt: RESOLVED_AT,
  beforeSha256: "before",
  afterSha256: "after",
  patch: LANDED_PATCH,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function stateOf(edit: CodeEditUpsert): CodeEditState {
  return {
    status: edit.status,
    proposedAt: edit.proposedAt,
    patch: edit.patch,
    proposedPatch: edit.proposedPatch,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mergeCodeEdit", () => {
  test("an outcome resolves a proposal and replaces its diff with what landed", () => {
    expect(
      mergeCodeEdit({ existing: stateOf(PROPOSAL), incoming: OUTCOME }),
    ).toMatchObject({
      status: CodeEditStatus.Applied,
      resolvedAt: RESOLVED_AT,
      patch: LANDED_PATCH,
      proposedPatch: null,
      beforeSha256: "before",
      afterSha256: "after",
    });
  });

  test("a modified outcome keeps the proposal the row already held", () => {
    const changes = mergeCodeEdit({
      existing: stateOf(PROPOSAL),
      incoming: {
        ...OUTCOME,
        status: CodeEditStatus.Modified,
        proposedPatch: "read back off the result",
      },
    });

    expect(changes?.status).toBe(CodeEditStatus.Modified);
    expect(changes?.proposedPatch).toBe(PROPOSAL_PATCH);
  });

  test("a failure resolves a proposal", () => {
    expect(
      mergeCodeEdit({
        existing: stateOf(PROPOSAL),
        incoming: { ...OUTCOME, status: CodeEditStatus.Failed },
      })?.status,
    ).toBe(CodeEditStatus.Failed);
  });

  test("an observed outcome overrides a rejection the sweep inferred", () => {
    expect(
      mergeCodeEdit({
        existing: { ...stateOf(PROPOSAL), status: CodeEditStatus.Rejected },
        incoming: OUTCOME,
      })?.status,
    ).toBe(CodeEditStatus.Applied);
  });

  test("a late proposal never moves an outcome back, only fills its time", () => {
    const changes = mergeCodeEdit({
      existing: { ...stateOf(OUTCOME), proposedAt: null },
      incoming: PROPOSAL,
    });

    expect(changes).toEqual({ proposedAt: PROPOSED_AT });
  });

  test("a late proposal supplies the agent's diff to a modified row", () => {
    const changes = mergeCodeEdit({
      existing: {
        ...stateOf(OUTCOME),
        status: CodeEditStatus.Modified,
        proposedPatch: "read back off the result",
      },
      incoming: PROPOSAL,
    });

    expect(changes).toEqual({
      proposedAt: PROPOSED_AT,
      proposedPatch: PROPOSAL_PATCH,
    });
  });

  test("a redelivered hook and a second outcome are no-ops", () => {
    expect(
      mergeCodeEdit({ existing: stateOf(PROPOSAL), incoming: PROPOSAL }),
    ).toBeNull();
    expect(
      mergeCodeEdit({ existing: stateOf(OUTCOME), incoming: OUTCOME }),
    ).toBeNull();
    expect(
      mergeCodeEdit({
        existing: stateOf(OUTCOME),
        incoming: { ...OUTCOME, status: CodeEditStatus.Failed },
      }),
    ).toBeNull();
  });

  test("an outcome with no prompt id keeps the one the proposal stored", () => {
    const changes = mergeCodeEdit({
      existing: stateOf(PROPOSAL),
      incoming: { ...OUTCOME, promptId: null },
    });

    expect(changes).not.toHaveProperty("promptId");
  });
});
