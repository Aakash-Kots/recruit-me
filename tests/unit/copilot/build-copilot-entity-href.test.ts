import { describe, expect, test } from "vitest";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { buildCopilotEntityHref } from "@/lib/helpers/copilot/build-copilot-entity-href";
import type { CopilotEntityLinkTarget } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCopilotEntityHref", () => {
  test.each<[CopilotEntityLinkTarget, string]>([
    [{ kind: CopilotEntityKind.Assessment, id: "asm_1", roleId: null }, "/org/acme/assessments/asm_1"],
    [{ kind: CopilotEntityKind.Candidate, id: "prof_1", roleId: null }, "/org/acme/candidates/prof_1"],
    [{ kind: CopilotEntityKind.Role, id: "role_1", roleId: null }, "/org/acme/roles/role_1"],
    [{ kind: CopilotEntityKind.RoleCandidate, id: "rc_1", roleId: null }, "/org/acme/role-candidates/rc_1"],
    [
      { kind: CopilotEntityKind.RoleAssessment, id: "ra_1", roleId: "role_1" },
      "/org/acme/roles/role_1/assessments/ra_1",
    ],
  ])("links %o to its page", (target, href) => {
    expect(buildCopilotEntityHref({ orgSlug: "acme", target })).toBe(href);
  });
});
