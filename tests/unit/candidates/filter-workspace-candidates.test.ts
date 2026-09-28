import { describe, expect, test } from "vitest";
import {
  CandidateRoleScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { filterWorkspaceCandidates } from "@/lib/helpers/candidates/filter-workspace-candidates";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import {
  buildRoleCandidate,
  buildWorkspaceCandidate,
} from "./_build-workspace-candidate";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: ParsedFilterQuery<CandidatesFilterKey> = { qualifiers: {}, text: "" };

const ADA = buildWorkspaceCandidate({
  id: "ada",
  name: "Ada Lovelace",
  headline: "Backend engineer",
  location: "London",
  roleCandidates: [
    buildRoleCandidate({ roleCandidateId: "ada-1", roleName: "Backend" }),
    buildRoleCandidate({ roleCandidateId: "ada-2", roleName: "Platform", status: RoleCandidateStatus.Rejected }),
  ],
});

const GRACE = buildWorkspaceCandidate({
  id: "grace",
  name: "Grace Hopper",
  roleCandidates: [
    buildRoleCandidate({
      roleCandidateId: "grace-1",
      roleName: "Backend",
      status: RoleCandidateStatus.Hired,
    }),
  ],
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("filterWorkspaceCandidates", () => {
  test("the active scope hides decided role candidates and drops a candidate left with none", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateRoleScope.Active,
      filter: NO_FILTER,
    });
    expect(result.map((entry) => entry.candidate.name)).toEqual(["Ada Lovelace"]);
    expect(result[0]?.roleCandidates.map((roleCandidate) => roleCandidate.roleCandidateId)).toEqual(["ada-1"]);
  });

  test("the all scope keeps decided role candidates", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateRoleScope.All,
      filter: NO_FILTER,
    });
    expect(result.map((entry) => entry.candidate.name)).toEqual([
      "Ada Lovelace",
      "Grace Hopper",
    ]);
  });

  test("a role qualifier narrows each candidate to the role candidate lines that match", () => {
    const [ada] = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateRoleScope.All,
      filter: { qualifiers: { [CandidatesFilterKey.Role]: ["platform"] }, text: "" },
    });
    expect(ada?.roleCandidates.map((roleCandidate) => roleCandidate.roleCandidateId)).toEqual(["ada-2"]);
  });

  test("values OR within a key", () => {
    const [ada] = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateRoleScope.All,
      filter: {
        qualifiers: { [CandidatesFilterKey.Status]: ["active", "rejected"] },
        text: "",
      },
    });
    expect(ada?.roleCandidates.map((roleCandidate) => roleCandidate.roleCandidateId)).toEqual(["ada-1", "ada-2"]);
  });

  test("keys AND, so a role and a decision from different role candidates match nothing", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateRoleScope.All,
      filter: {
        qualifiers: {
          [CandidatesFilterKey.Role]: ["backend"],
          [CandidatesFilterKey.Status]: ["rejected"],
        },
        text: "",
      },
    });
    expect(result).toEqual([]);
  });

  test("free text matches the name, headline or location, case-insensitively", () => {
    const byLocation = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateRoleScope.All,
      filter: { qualifiers: {}, text: "london" },
    });
    const byName = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateRoleScope.All,
      filter: { qualifiers: {}, text: "HOPPER" },
    });
    expect(byLocation.map((entry) => entry.candidate.name)).toEqual(["Ada Lovelace"]);
    expect(byName.map((entry) => entry.candidate.name)).toEqual(["Grace Hopper"]);
  });
});
