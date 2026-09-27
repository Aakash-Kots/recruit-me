import { describe, expect, test } from "vitest";
import {
  CandidateLeadScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import { LeadStatus } from "@/lib/enums/leads";
import { filterWorkspaceCandidates } from "@/lib/helpers/candidates/filter-workspace-candidates";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import {
  buildLead,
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
  leads: [
    buildLead({ leadId: "ada-1", roleName: "Backend" }),
    buildLead({ leadId: "ada-2", roleName: "Platform", status: LeadStatus.Rejected }),
  ],
});

const GRACE = buildWorkspaceCandidate({
  id: "grace",
  name: "Grace Hopper",
  leads: [
    buildLead({
      leadId: "grace-1",
      roleName: "Backend",
      status: LeadStatus.Hired,
    }),
  ],
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("filterWorkspaceCandidates", () => {
  test("the active scope hides decided leads and drops a candidate left with none", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateLeadScope.Active,
      filter: NO_FILTER,
    });
    expect(result.map((entry) => entry.candidate.name)).toEqual(["Ada Lovelace"]);
    expect(result[0]?.leads.map((lead) => lead.leadId)).toEqual(["ada-1"]);
  });

  test("the all scope keeps decided leads", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateLeadScope.All,
      filter: NO_FILTER,
    });
    expect(result.map((entry) => entry.candidate.name)).toEqual([
      "Ada Lovelace",
      "Grace Hopper",
    ]);
  });

  test("a role qualifier narrows each candidate to the lead lines that match", () => {
    const [ada] = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateLeadScope.All,
      filter: { qualifiers: { [CandidatesFilterKey.Role]: ["platform"] }, text: "" },
    });
    expect(ada?.leads.map((lead) => lead.leadId)).toEqual(["ada-2"]);
  });

  test("values OR within a key", () => {
    const [ada] = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateLeadScope.All,
      filter: {
        qualifiers: { [CandidatesFilterKey.Status]: ["active", "rejected"] },
        text: "",
      },
    });
    expect(ada?.leads.map((lead) => lead.leadId)).toEqual(["ada-1", "ada-2"]);
  });

  test("keys AND, so a role and a decision from different leads match nothing", () => {
    const result = filterWorkspaceCandidates({
      candidates: [ADA],
      scope: CandidateLeadScope.All,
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
      scope: CandidateLeadScope.All,
      filter: { qualifiers: {}, text: "london" },
    });
    const byName = filterWorkspaceCandidates({
      candidates: [ADA, GRACE],
      scope: CandidateLeadScope.All,
      filter: { qualifiers: {}, text: "HOPPER" },
    });
    expect(byLocation.map((entry) => entry.candidate.name)).toEqual(["Ada Lovelace"]);
    expect(byName.map((entry) => entry.candidate.name)).toEqual(["Grace Hopper"]);
  });
});
