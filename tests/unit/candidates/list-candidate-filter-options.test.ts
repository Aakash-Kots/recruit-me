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
      buildLead({ leadId: "ada-1", pipelineName: "Platform", stageName: "Take-home" }),
      buildLead({ leadId: "ada-2", pipelineName: "Backend", stageName: "Intro call" }),
    ],
  }),
  buildWorkspaceCandidate({
    id: "grace",
    name: "Grace Hopper",
    leads: [
      buildLead({ leadId: "grace-1", pipelineName: "Backend", stageName: "Intro call" }),
      buildLead({
        leadId: "grace-2",
        pipelineName: "Design",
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
  test("lists each pipeline and stage in scope once, sorted by name", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.Active,
        selectedPipelineTokens: [],
      }),
    ).toEqual({
      pipelineNames: ["Backend", "Platform"],
      stageNames: ["Intro call", "Take-home"],
    });
  });

  test("the all scope offers pipelines and stages that only closed leads sit in", () => {
    const options = listCandidateFilterOptions({
      candidates: CANDIDATES,
      scope: CandidateLeadScope.All,
      selectedPipelineTokens: [],
    });
    expect(options.pipelineNames).toContain("Design");
    expect(options.stageNames).toContain("Offer");
  });

  test("stages narrow to the ticked pipelines", () => {
    expect(
      listCandidateFilterOptions({
        candidates: CANDIDATES,
        scope: CandidateLeadScope.Active,
        selectedPipelineTokens: ["platform"],
      }).stageNames,
    ).toEqual(["Take-home"]);
  });
});
