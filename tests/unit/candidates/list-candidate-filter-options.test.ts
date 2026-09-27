import { describe, expect, test } from "vitest";
import { CandidateLeadScope } from "@/lib/enums/candidates";
import { LeadStatus } from "@/lib/enums/leads";
import { listCandidateFilterOptions } from "@/lib/helpers/candidates/list-candidate-filter-options";
import {
  buildLead,
  buildWorkspaceCandidate,
} from "./_build-workspace-candidate";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CANDIDATES = [
  buildWorkspaceCandidate({
    id: "ada",
    name: "Ada Lovelace",
    leads: [
      buildLead({ leadId: "ada-1", roleName: "Platform" }),
      buildLead({ leadId: "ada-2", roleName: "Backend", status: LeadStatus.Hired }),
    ],
  }),
  buildWorkspaceCandidate({
    id: "grace",
    name: "Grace Hopper",
    leads: [
      buildLead({ leadId: "grace-1", roleName: "Backend" }),
      buildLead({
        leadId: "grace-2",
        roleName: "Design",
        status: LeadStatus.Rejected,
      }),
    ],
  }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCandidateFilterOptions", () => {
  test("lists each role in scope once by name, and the decisions present in LeadStatus order", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.Active,
        selectedRoleTokens: [],
      }),
    ).toEqual({
      roleNames: ["Backend", "Platform"],
      statuses: [LeadStatus.Active],
    });
  });

  test("the all scope offers roles and decisions that only decided leads carry", () => {
    const options = listCandidateFilterOptions({
      candidates: CANDIDATES,
      scope: CandidateLeadScope.All,
      selectedRoleTokens: [],
    });
    expect(options.roleNames).toContain("Design");
    expect(options.statuses).toEqual([LeadStatus.Active, LeadStatus.Hired, LeadStatus.Rejected]);
  });

  test("decisions narrow to the ticked roles", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.All,
        selectedRoleTokens: ["backend"],
      }).statuses,
    ).toEqual([LeadStatus.Active, LeadStatus.Hired]);
  });
});
