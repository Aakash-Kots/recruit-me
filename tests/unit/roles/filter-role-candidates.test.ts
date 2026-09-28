import { describe, expect, test } from "vitest";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleCandidateFilterKey } from "@/lib/enums/roles";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { RoleCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRoleCandidateInput = {
  roleCandidateId: string;
  name: string;
  headline?: string | null;
  languages?: string[];
  createdAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: ParsedFilterQuery<RoleCandidateFilterKey> = { qualifiers: {}, text: "" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRoleCandidate({
  roleCandidateId,
  name,
  headline = null,
  languages = [],
  createdAt,
}: BuildRoleCandidateInput): RoleCandidate {
  return {
    roleCandidateId,
    candidate: {
      candidateProfileId: `profile-${roleCandidateId}`,
      userId: `user-${roleCandidateId}`,
      name,
      image: null,
      headline,
      location: null,
      yearsExperience: null,
      isSearchable: true,
    },
    languages,
    status: RoleCandidateStatus.Active,
    assessments: [],
    createdAt,
    updatedAt: createdAt,
  };
}

const ADA = buildRoleCandidate({
  roleCandidateId: "role-candidate-ada",
  name: "Ada Park",
  headline: "Backend engineer",
  languages: ["Go", "Rust"],
  createdAt: new Date("2026-09-01T00:00:00Z"),
});

const BEN = buildRoleCandidate({
  roleCandidateId: "role-candidate-ben",
  name: "Ben Ito",
  headline: "Frontend engineer",
  languages: ["TypeScript"],
  createdAt: new Date("2026-09-03T00:00:00Z"),
});

const CANDIDATES = [ADA, BEN];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("filterRoleCandidates", () => {
  test("an empty filter keeps everyone, most recently added first", () => {
    const filtered = filterRoleCandidates({
      candidates: CANDIDATES,
      filter: NO_FILTER,
    });
    expect(filtered.map((entry) => entry.roleCandidateId)).toEqual(["role-candidate-ben", "role-candidate-ada"]);
  });

  test("a lang qualifier keeps candidates with any matching language, case-insensitively", () => {
    const filtered = filterRoleCandidates({
      candidates: CANDIDATES,
      filter: { qualifiers: { [RoleCandidateFilterKey.Lang]: ["rust"] }, text: "" },
    });
    expect(filtered.map((entry) => entry.roleCandidateId)).toEqual(["role-candidate-ada"]);
  });

  test("every free-text word must appear in the name or headline", () => {
    const filtered = filterRoleCandidates({
      candidates: CANDIDATES,
      filter: { qualifiers: {}, text: "frontend ben" },
    });
    expect(filtered.map((entry) => entry.roleCandidateId)).toEqual(["role-candidate-ben"]);
  });

  test("does not mutate the input list", () => {
    const input = [ADA, BEN];
    filterRoleCandidates({ candidates: input, filter: NO_FILTER });
    expect(input).toEqual([ADA, BEN]);
  });
});
