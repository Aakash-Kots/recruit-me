import { describe, expect, test } from "vitest";
import {
  CopilotEntityKind,
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { addCopilotEntityTargets } from "@/lib/helpers/copilot/collect-copilot-entity-targets";
import type { CopilotActionView } from "@/lib/schemas";
import type {
  CopilotEntityLinkTarget,
  CopilotMessageView,
  CopilotToolMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToolRowInput = {
  name: CopilotToolName;
  args?: unknown;
  result: unknown;
  isError?: boolean;
  action?: CopilotActionView | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toolRow({
  name,
  args = {},
  result,
  isError = false,
  action = null,
}: ToolRowInput): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal: 1,
    status: CopilotMessageStatus.Completed,
    callId: "call_1",
    name,
    args,
    result: typeof result === "string" ? result : JSON.stringify(result),
    truncated: false,
    isError,
    action,
  };
}

function collect(
  rows: CopilotMessageView[],
): ReadonlyMap<string, CopilotEntityLinkTarget> {
  return addCopilotEntityTargets(new Map(), rows);
}

function keysOf(
  targets: ReadonlyMap<string, CopilotEntityLinkTarget>,
): string[] {
  return [...targets.keys()].sort();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addCopilotEntityTargets", () => {
  test("nested role assessments inherit the role they sit under", () => {
    const targets = collect([
      toolRow({
        name: CopilotToolName.ListRoles,
        result: [
          {
            roleId: "role_1",
            name: "Backend",
            assessments: [{ roleAssessmentId: "ra_1", title: "Take-home" }],
          },
        ],
      }),
    ]);

    expect(targets.get("role_assessment:ra_1")).toEqual({
      kind: CopilotEntityKind.RoleAssessment,
      id: "ra_1",
      roleId: "role_1",
    });
    expect(keysOf(targets)).toEqual(["role:role_1", "role_assessment:ra_1"]);
  });

  test("reads every id field in a role's candidates", () => {
    const targets = collect([
      toolRow({
        name: CopilotToolName.GetRole,
        args: { roleId: "role_1" },
        result: {
          roleId: "role_1",
          candidates: [
            {
              roleCandidateId: "rc_1",
              candidateProfileId: "prof_1",
              assessments: [{ assessmentId: "asm_1" }],
            },
          ],
        },
      }),
    ]);

    expect(keysOf(targets)).toEqual([
      "assessment:asm_1",
      "candidate:prof_1",
      "role:role_1",
      "role_candidate:rc_1",
    ]);
  });

  test("takes search matches by kind and id, skipping a role assessment with no role", () => {
    const targets = collect([
      toolRow({
        name: CopilotToolName.SearchWorkspace,
        result: {
          matches: [
            {
              kind: CopilotEntityKind.Candidate,
              id: "prof_1",
              label: "Priya",
              sublabel: null,
            },
            {
              kind: CopilotEntityKind.RoleAssessment,
              id: "ra_1",
              label: "Take-home",
              sublabel: "Backend",
            },
            { kind: "commit", id: "abc123", label: "x", sublabel: null },
          ],
        },
      }),
    ]);

    expect(keysOf(targets)).toEqual(["candidate:prof_1"]);
  });

  test("counts a read's args only when the call succeeded", () => {
    const succeeded = toolRow({
      name: CopilotToolName.GetAssessmentOverview,
      args: { assessmentId: "asm_1" },
      result: { summary: "…" },
    });
    const failed = toolRow({
      name: CopilotToolName.GetRole,
      args: { roleId: "role_guess" },
      result: "Role not found.",
      isError: true,
    });

    expect(keysOf(collect([succeeded, failed]))).toEqual(["assessment:asm_1"]);
  });

  test("ignores proposals, whose ids are the model's own", () => {
    const targets = collect([
      toolRow({
        name: CopilotToolName.AddRoleCandidateNote,
        args: { roleCandidateId: "rc_1", body: "Note" },
        result: {},
      }),
    ]);

    expect(targets.size).toBe(0);
  });

  test("falls back to id fields in a truncated result, dropping role assessments", () => {
    const truncated = `[{"roleId":"role_1","assessments":[{"roleAssessmentId":"ra_1"}]},{"roleId":"role_2","na\n[truncated 400 chars]`;
    const targets = collect([
      toolRow({ name: CopilotToolName.ListRoles, result: truncated }),
    ]);

    expect(keysOf(targets)).toEqual(["role:role_1", "role:role_2"]);
  });

  test("collects pinned entities, except role assessments", () => {
    const user: CopilotUserMessageView = {
      kind: CopilotMessagePayloadKind.User,
      sentAt: "2026-10-06T09:00:00.000Z",
      ordinal: 0,
      status: CopilotMessageStatus.Completed,
      text: "Tell me about this",
      focus: [
        {
          kind: CopilotEntityKind.Candidate,
          id: "prof_1",
          label: "Priya",
          sublabel: null,
        },
        {
          kind: CopilotEntityKind.RoleAssessment,
          id: "ra_1",
          label: "Take-home",
          sublabel: null,
        },
      ],
    };

    expect(keysOf(collect([user]))).toEqual(["candidate:prof_1"]);
  });
});

describe("addCopilotEntityTargets identity", () => {
  const ROLE_READ = toolRow({
    name: CopilotToolName.GetRole,
    args: { roleId: "role_1" },
    result: {},
  });

  test("returns the same map when nothing is new", () => {
    const current = collect([ROLE_READ]);

    expect(addCopilotEntityTargets(current, [ROLE_READ])).toBe(current);
    expect(addCopilotEntityTargets(current, [])).toBe(current);
  });

  test("adds new targets in a new map", () => {
    const current = collect([ROLE_READ]);
    const next = addCopilotEntityTargets(current, [
      toolRow({
        name: CopilotToolName.GetCandidate,
        args: { candidateProfileId: "prof_1" },
        result: {},
      }),
    ]);

    expect(next).not.toBe(current);
    expect([...next.keys()]).toEqual(["role:role_1", "candidate:prof_1"]);
    expect(current.size).toBe(1);
  });
});
