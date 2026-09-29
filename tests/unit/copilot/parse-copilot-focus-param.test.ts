import { describe, expect, test } from "vitest";
import { COPILOT_FOCUS_MAX_REFS } from "@/lib/constants/copilot";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import {
  parseCopilotEntityCode,
  parseCopilotFocusParam,
} from "@/lib/helpers/copilot/parse-copilot-focus-param";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseCopilotFocusParam", () => {
  test("maps each prefix to its entity kind, in order", () => {
    expect(
      parseCopilotFocusParam("A:asm_1,P:prof_1,R:role_1,L:role_candidate_1,B:ra_1"),
    ).toEqual([
      { kind: CopilotEntityKind.Assessment, id: "asm_1" },
      { kind: CopilotEntityKind.Candidate, id: "prof_1" },
      { kind: CopilotEntityKind.Role, id: "role_1" },
      { kind: CopilotEntityKind.RoleCandidate, id: "role_candidate_1" },
      { kind: CopilotEntityKind.RoleAssessment, id: "ra_1" },
    ]);
  });

  test("treats a missing param as no focus", () => {
    expect(parseCopilotFocusParam(undefined)).toEqual([]);
    expect(parseCopilotFocusParam("")).toEqual([]);
  });

  test("joins a repeated param into one list", () => {
    expect(parseCopilotFocusParam(["A:asm_1", "R:role_1"])).toEqual([
      { kind: CopilotEntityKind.Assessment, id: "asm_1" },
      { kind: CopilotEntityKind.Role, id: "role_1" },
    ]);
  });

  test("drops malformed entries instead of failing the page", () => {
    expect(
      parseCopilotFocusParam(`X:asm_1,A:,noprefix,A:${"x".repeat(65)}, A:asm_2 `),
    ).toEqual([{ kind: CopilotEntityKind.Assessment, id: "asm_2" }]);
  });

  test("drops duplicates but keeps the same id under another kind", () => {
    expect(parseCopilotFocusParam("A:id_1,A:id_1,R:id_1")).toEqual([
      { kind: CopilotEntityKind.Assessment, id: "id_1" },
      { kind: CopilotEntityKind.Role, id: "id_1" },
    ]);
  });

  test("caps the result at the pin limit", () => {
    const value = Array.from(
      { length: COPILOT_FOCUS_MAX_REFS + 3 },
      (_, index) => `A:asm_${index}`,
    ).join(",");

    const refs = parseCopilotFocusParam(value);
    expect(refs).toHaveLength(COPILOT_FOCUS_MAX_REFS);
    expect(refs[0]?.id).toBe("asm_0");
  });
});

describe("parseCopilotEntityCode", () => {
  test("parses one code into its kind and id", () => {
    expect(parseCopilotEntityCode("B:ra_1")).toEqual({
      kind: CopilotEntityKind.RoleAssessment,
      id: "ra_1",
    });
  });

  test("rejects web links, paths and unknown prefixes", () => {
    expect(parseCopilotEntityCode("https://example.com")).toBeNull();
    expect(parseCopilotEntityCode("/org/acme/roles/role_1")).toBeNull();
    expect(parseCopilotEntityCode("K:chunk-1")).toBeNull();
  });
});
