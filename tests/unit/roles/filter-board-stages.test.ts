import { describe, expect, test } from "vitest";
import { RoleLeadFilterKey, RoleStageKind } from "@/lib/enums/roles";
import { filterBoardStages } from "@/lib/helpers/roles/filter-board-stages";
import type { LeadCandidateSummary, BoardLead } from "@/lib/types/leads";
import type { BoardStage } from "@/lib/types/roles";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildBoardLeadInput = {
  leadId: string;
  name: string;
  headline?: string | null;
  languages?: string[];
};

type BuildBoardStageInput = {
  id: string;
  name: string;
  kind: RoleStageKind;
  position: number;
  leads?: BoardLead[];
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
    headline: input.headline ?? null,
    location: null,
    yearsExperience: null,
    isSearchable: true,
  };
}

function buildLead(input: BuildBoardLeadInput): BoardLead {
  return {
    leadId: input.leadId,
    candidate: buildCandidate(input),
    languages: input.languages ?? [],
    daysInStage: 0,
  };
}

function buildStage({ id, name, kind, position, leads = [] }: BuildBoardStageInput): BoardStage {
  return { id, name, kind, position, leads };
}

// The ladder every new role starts with, plus one custom stage, each
// holding one distinguishable lead so stage- and lead-level matches can be
// told apart in a single fixture.
function buildDefaultLadder(): BoardStage[] {
  return [
    buildStage({
      id: "sourced",
      name: "Sourced",
      kind: RoleStageKind.Sourced,
      position: 1000,
      leads: [buildLead({ leadId: "ada", name: "Ada Lovelace", headline: "Backend engineer", languages: ["Go"] })],
    }),
    buildStage({
      id: "phone-screen",
      name: "Phone screen",
      kind: RoleStageKind.Screening,
      position: 2000,
      leads: [buildLead({ leadId: "grace", name: "Grace Hopper", headline: "Compiler wizard", languages: ["Rust"] })],
    }),
    buildStage({
      id: "take-home",
      name: "Take-home",
      kind: RoleStageKind.Assessment,
      position: 3000,
      leads: [buildLead({ leadId: "alan", name: "Alan Turing", headline: null, languages: ["Go"] })],
    }),
    buildStage({
      id: "technical-screen",
      name: "Technical screen",
      kind: RoleStageKind.Screening,
      position: 4000,
      leads: [buildLead({ leadId: "barbara", name: "Barbara Liskov", headline: "Type theory researcher", languages: ["Python"] })],
    }),
    buildStage({
      id: "offer",
      name: "Offer",
      kind: RoleStageKind.Offer,
      position: 5000,
      leads: [buildLead({ leadId: "margaret", name: "Margaret Hamilton", headline: "Flight software lead", languages: ["Go", "C"] })],
    }),
    buildStage({
      id: "panel-review",
      name: "Panel review",
      kind: RoleStageKind.Custom,
      position: 6000,
      leads: [buildLead({ leadId: "katherine", name: "Katherine Johnson", headline: "Orbital mechanics", languages: ["Fortran"] })],
    }),
  ];
}

function buildFilter(
  overrides: Partial<ParsedFilterQuery<RoleLeadFilterKey>> = {},
): ParsedFilterQuery<RoleLeadFilterKey> {
  return { qualifiers: {}, text: "", ...overrides };
}

function leadIdsOf(stages: BoardStage[]): string[] {
  return stages.flatMap((stage) => stage.leads.map((lead) => lead.leadId));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("filterBoardStages", () => {
  test("an empty filter returns every lead and every stage", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({ stages, filter: buildFilter() });
    expect(result).toEqual(stages);
  });

  test("stage=take-home matches a stage by its name", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Stage]: ["take-home"] } }),
    });
    expect(result).toHaveLength(stages.length);
    expect(leadIdsOf(result)).toEqual(["alan"]);
    expect(result.find((stage) => stage.id === "take-home")?.leads.map((lead) => lead.leadId)).toEqual(["alan"]);
  });

  test("stage=screening matches every stage of that kind by its label", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Stage]: ["screening"] } }),
    });
    expect(leadIdsOf(result)).toEqual(["grace", "barbara"]);
  });

  test("stage=phone-screen matches Phone screen by its hyphenated name", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Stage]: ["phone-screen"] } }),
    });
    expect(leadIdsOf(result)).toEqual(["grace"]);
  });

  test("non-matching stages are kept with empty leads, so the stage count is unchanged", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Stage]: ["offer"] } }),
    });
    expect(result).toHaveLength(stages.length);
    for (const stage of result) {
      if (stage.id === "offer") continue;
      expect(stage.leads).toEqual([]);
    }
  });

  test("lang=go,rust ORs leads across the listed languages", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Lang]: ["go", "rust"] } }),
    });
    expect(leadIdsOf(result)).toEqual(["ada", "grace", "alan", "margaret"]);
  });

  test("lang matching is case-insensitive", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Lang]: ["GO"] } }),
    });
    expect(leadIdsOf(result)).toEqual(["ada", "alan", "margaret"]);
  });

  test("multiple keys AND together", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({
      stages,
      filter: buildFilter({
        qualifiers: {
          [RoleLeadFilterKey.Stage]: ["screening"],
          [RoleLeadFilterKey.Lang]: ["rust"],
        },
      }),
    });
    // Both screening stages match the stage filter, but only Phone screen's lead speaks Rust.
    expect(result.find((stage) => stage.id === "phone-screen")?.leads.map((lead) => lead.leadId)).toEqual(["grace"]);
    expect(result.find((stage) => stage.id === "technical-screen")?.leads).toEqual([]);
    expect(result.find((stage) => stage.id === "sourced")?.leads).toEqual([]);
  });

  test("free text matches a candidate's name", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({ stages, filter: buildFilter({ text: "turing" }) });
    expect(leadIdsOf(result)).toEqual(["alan"]);
  });

  test("free text matches a candidate's headline, and every word must match", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({ stages, filter: buildFilter({ text: "flight lead" }) });
    expect(leadIdsOf(result)).toEqual(["margaret"]);
  });

  test("free text tolerates a null headline instead of throwing", () => {
    const stages = buildDefaultLadder();
    const result = filterBoardStages({ stages, filter: buildFilter({ text: "alan turing" }) });
    expect(leadIdsOf(result)).toEqual(["alan"]);
  });

  test("does not mutate the input stages", () => {
    const stages = buildDefaultLadder();
    const before = structuredClone(stages);
    filterBoardStages({
      stages,
      filter: buildFilter({ qualifiers: { [RoleLeadFilterKey.Stage]: ["offer"] } }),
    });
    expect(stages).toEqual(before);
  });
});
