import { describe, expect, test } from "vitest";
import { CandidateRoleScope } from "@/lib/enums/candidates";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { listCandidateFilterOptions } from "@/lib/helpers/candidates/list-candidate-filter-options";
import {
  buildRoleCandidate,
  buildWorkspaceCandidate,
} from "./_build-workspace-candidate";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CANDIDATES = [
  buildWorkspaceCandidate({
    id: "ada",
    name: "Ada Lovelace",
    roleCandidates: [
      buildRoleCandidate({ roleCandidateId: "ada-1", roleName: "Platform" }),
      buildRoleCandidate({ roleCandidateId: "ada-2", roleName: "Backend", status: RoleCandidateStatus.Hired }),
    ],
  }),
  buildWorkspaceCandidate({
    id: "grace",
    name: "Grace Hopper",
    roleCandidates: [
      buildRoleCandidate({ roleCandidateId: "grace-1", roleName: "Backend" }),
      buildRoleCandidate({
        roleCandidateId: "grace-2",
        roleName: "Design",
        status: RoleCandidateStatus.Rejected,
      }),
    ],
  }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCandidateFilterOptions", () => {
  test("lists each role in scope once by name, and the decisions present in RoleCandidateStatus order", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateRoleScope.Active,
        selectedRoleTokens: [],
      }),
    ).toEqual({
      roleNames: ["Backend", "Platform"],
      statuses: [RoleCandidateStatus.Active],
    });
  });

  test("the all scope offers roles and decisions that only decided role candidates carry", () => {
    const options = listCandidateFilterOptions({
      candidates: CANDIDATES,
      scope: CandidateRoleScope.All,
      selectedRoleTokens: [],
    });
    expect(options.roleNames).toContain("Design");
    expect(options.statuses).toEqual([RoleCandidateStatus.Active, RoleCandidateStatus.Hired, RoleCandidateStatus.Rejected]);
  });

  test("decisions narrow to the ticked roles", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateRoleScope.All,
        selectedRoleTokens: ["backend"],
      }).statuses,
    ).toEqual([RoleCandidateStatus.Active, RoleCandidateStatus.Hired]);
  });
});
