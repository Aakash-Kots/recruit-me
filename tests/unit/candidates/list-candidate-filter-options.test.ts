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
      buildLead({ leadId: "ada-1", roleName: "Platform", stageName: "Take-home" }),
      buildLead({ leadId: "ada-2", roleName: "Backend", stageName: "Phone screen" }),
    ],
  }),
  buildWorkspaceCandidate({
    id: "grace",
    name: "Grace Hopper",
    leads: [
      buildLead({ leadId: "grace-1", roleName: "Backend", stageName: "Phone screen" }),
      buildLead({
        leadId: "grace-2",
        roleName: "Design",
        stageName: "Offer",
        status: LeadStatus.Rejected,
      }),
    ],
  }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCandidateFilterOptions", () => {
  test("lists each role and stage in scope once, sorted by name", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.Active,
        selectedRoleTokens: [],
      }),
    ).toEqual({
      roleNames: ["Backend", "Platform"],
      stageNames: ["Phone screen", "Take-home"],
    });
  });

  test("the all scope offers roles and stages that only closed leads sit in", () => {
    const options = listCandidateFilterOptions({
      candidates: CANDIDATES,
      scope: CandidateLeadScope.All,
      selectedRoleTokens: [],
    });
    expect(options.roleNames).toContain("Design");
    expect(options.stageNames).toContain("Offer");
  });

  test("stages narrow to the ticked roles", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.Active,
        selectedRoleTokens: ["platform"],
      }).stageNames,
    ).toEqual(["Take-home"]);
  });
});
