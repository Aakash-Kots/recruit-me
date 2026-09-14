import { describe, expect, test } from "vitest";
import { PipelineLeadSort, PipelineStageKind } from "@/lib/enums/pipelines";
import { listPipelineLeadRows } from "@/lib/helpers/pipelines/list-pipeline-lead-rows";
import type { BoardLead, LeadCandidateSummary } from "@/lib/types/leads";
import type { BoardStage } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildBoardLeadInput = {
  leadId: string;
  name: string;
  daysInStage: number;
};

type BuildBoardStageInput = {
  id: string;
  name: string;
  position: number;
  leads: BoardLead[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildCandidate(input: BuildBoardLeadInput): LeadCandidateSummary {
  return {
    candidateProfileId: input.leadId,
    userId: input.leadId,
    name: input.name,
    image: null,
    headline: null,
    location: null,
    yearsExperience: null,
    isSearchable: true,
  };
}

function buildLead(input: BuildBoardLeadInput): BoardLead {
  return {
    leadId: input.leadId,
    candidate: buildCandidate(input),
    languages: [],
    daysInStage: input.daysInStage,
  };
}

function buildStage({ id, name, position, leads }: BuildBoardStageInput): BoardStage {
  return { id, name, kind: PipelineStageKind.Sourced, position, leads };
}

// Two stages, three leads, with one days-in-stage tie (l2/l3) across stages so
// sort stability can be checked without ambiguity.
function buildTwoStageBoard(): BoardStage[] {
  return [
    buildStage({
      id: "s1",
      name: "Sourced",
      position: 1000,
      leads: [
        buildLead({ leadId: "l1", name: "Charlie", daysInStage: 2 }),
        buildLead({ leadId: "l2", name: "Alice", daysInStage: 5 }),
      ],
    }),
    buildStage({
      id: "s2",
      name: "Intro call",
      position: 2000,
      leads: [buildLead({ leadId: "l3", name: "Bob", daysInStage: 5 })],
    }),
  ];
}

function leadIdsOf(rows: ReturnType<typeof listPipelineLeadRows>): string[] {
  return rows.map((row) => row.lead.leadId);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listPipelineLeadRows", () => {
  test("stageIndex is a 1-based ordinal and stageCount is the number of stages", () => {
    const stages = buildTwoStageBoard();
    const rows = listPipelineLeadRows({ stages, sort: PipelineLeadSort.StageOrder });

    expect(rows.find((row) => row.lead.leadId === "l1")).toMatchObject({ stageIndex: 1, stageCount: 2 });
    expect(rows.find((row) => row.lead.leadId === "l3")).toMatchObject({ stageIndex: 2, stageCount: 2 });
  });

  test("row.stage carries no leads key", () => {
    const stages = buildTwoStageBoard();
    const [row] = listPipelineLeadRows({ stages, sort: PipelineLeadSort.StageOrder });

    expect(row?.stage).toEqual({ id: "s1", name: "Sourced", kind: PipelineStageKind.Sourced, position: 1000 });
    expect(row?.stage).not.toHaveProperty("leads");
  });

  test("StageOrder keeps stage order, then within-stage order", () => {
    const stages = buildTwoStageBoard();
    const rows = listPipelineLeadRows({ stages, sort: PipelineLeadSort.StageOrder });
    expect(leadIdsOf(rows)).toEqual(["l1", "l2", "l3"]);
  });

  test("DaysInStage sorts descending, with ties kept in stage order (stable)", () => {
    const stages = buildTwoStageBoard();
    const rows = listPipelineLeadRows({ stages, sort: PipelineLeadSort.DaysInStage });
    // l2 (5) and l3 (5) tie; l2 precedes l3 in stage order, so it stays first.
    expect(leadIdsOf(rows)).toEqual(["l2", "l3", "l1"]);
  });

  test("Name sorts A to Z regardless of stage", () => {
    const stages = buildTwoStageBoard();
    const rows = listPipelineLeadRows({ stages, sort: PipelineLeadSort.Name });
    expect(leadIdsOf(rows)).toEqual(["l2", "l3", "l1"]);
  });

  test("does not mutate the input stages", () => {
    const stages = buildTwoStageBoard();
    const before = structuredClone(stages);
    listPipelineLeadRows({ stages, sort: PipelineLeadSort.DaysInStage });
    expect(stages).toEqual(before);
  });
});
