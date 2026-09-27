import { describe, expect, test } from "vitest";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleLeadFilterKey, RoleLeadSort } from "@/lib/enums/roles";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { RoleCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRoleCandidateInput = {
  leadId: string;
  name: string;
  headline?: string | null;
  languages?: string[];
  createdAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: ParsedFilterQuery<RoleLeadFilterKey> = { qualifiers: {}, text: "" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRoleCandidate({
  leadId,
  name,
  headline = null,
  languages = [],
  createdAt,
}: BuildRoleCandidateInput): RoleCandidate {
  return {
    leadId,
    candidate: {
      candidateProfileId: `profile-${leadId}`,
      userId: `user-${leadId}`,
      name,
      image: null,
      headline,
      location: null,
      yearsExperience: null,
      isSearchable: true,
    },
    languages,
    status: LeadStatus.Active,
    assessments: [],
    createdAt,
    updatedAt: createdAt,
  };
}

const ADA = buildRoleCandidate({
  leadId: "lead-ada",
  name: "Ada Park",
  headline: "Backend engineer",
  languages: ["Go", "Rust"],
  createdAt: new Date("2026-09-01T00:00:00Z"),
});

const BEN = buildRoleCandidate({
  leadId: "lead-ben",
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
      sort: RoleLeadSort.Added,
    });
    expect(filtered.map((entry) => entry.leadId)).toEqual(["lead-ben", "lead-ada"]);
  });

  test("the name sort orders alphabetically", () => {
    const filtered = filterRoleCandidates({
      candidates: [BEN, ADA],
      filter: NO_FILTER,
      sort: RoleLeadSort.Name,
    });
    expect(filtered.map((entry) => entry.leadId)).toEqual(["lead-ada", "lead-ben"]);
  });

  test("a lang qualifier keeps candidates with any matching language, case-insensitively", () => {
    const filtered = filterRoleCandidates({
      candidates: CANDIDATES,
      filter: { qualifiers: { [RoleLeadFilterKey.Lang]: ["rust"] }, text: "" },
      sort: RoleLeadSort.Added,
    });
    expect(filtered.map((entry) => entry.leadId)).toEqual(["lead-ada"]);
  });

  test("every free-text word must appear in the name or headline", () => {
    const filtered = filterRoleCandidates({
      candidates: CANDIDATES,
      filter: { qualifiers: {}, text: "frontend ben" },
      sort: RoleLeadSort.Added,
    });
    expect(filtered.map((entry) => entry.leadId)).toEqual(["lead-ben"]);
  });

  test("does not mutate the input list", () => {
    const input = [ADA, BEN];
    filterRoleCandidates({ candidates: input, filter: NO_FILTER, sort: RoleLeadSort.Added });
    expect(input).toEqual([ADA, BEN]);
  });
});
