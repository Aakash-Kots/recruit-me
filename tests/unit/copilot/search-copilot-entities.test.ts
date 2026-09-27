import { describe, expect, test, vi } from "vitest";
import { COPILOT_ENTITY_SEARCH_LIMIT_MAX } from "@/lib/constants/copilot";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { assessment, lead, role, roleAssessment } from "@/server/db/schema";
import { searchCopilotEntities } from "@/server/services/copilot/search-copilot-entities";
import {
  fakeCopilotDatabase,
  renderCondition,
  type StagedCopilotRows,
} from "./_fake-copilot-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";

const ASSESSMENT_ROWS = [
  {
    id: "asm_1",
    candidateName: "Priya Shah",
    title: "Payments",
    updatedAt: new Date("2026-09-20T00:00:00.000Z"),
  },
];

const CANDIDATE_ROWS = [
  {
    id: "prof_1",
    name: "Priya Shah",
    headline: "Backend engineer",
    lastTouchedAt: new Date("2026-09-22T00:00:00.000Z"),
  },
];

const ROLE_ROWS = [
  {
    id: "role_1",
    name: "Priya's team lead",
    updatedAt: new Date("2026-09-21T00:00:00.000Z"),
  },
];

const LEAD_ROWS = [
  {
    id: "lead_1",
    candidateName: "Priya Shah",
    roleName: "Backend Engineer",
    updatedAt: new Date("2026-09-19T00:00:00.000Z"),
  },
];

const ROLE_ASSESSMENT_ROWS = [
  {
    id: "ra_1",
    title: "Priya's payments take-home",
    status: "active",
    roleName: "Backend Engineer",
    updatedAt: new Date("2026-09-18T00:00:00.000Z"),
  },
];

const ALL_ROWS = new Map<unknown, StagedCopilotRows>([
  [assessment, ASSESSMENT_ROWS],
  // Candidates and leads both read from `lead`; only the lead query joins the role.
  [lead, (query) => (query.joins.includes(role) ? LEAD_ROWS : CANDIDATE_ROWS)],
  [role, ROLE_ROWS],
  [roleAssessment, ROLE_ASSESSMENT_ROWS],
]);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("searchCopilotEntities", () => {
  test("merges every kind newest first and drops the sort key", async () => {
    const fake = fakeCopilotDatabase(ALL_ROWS);

    const { matches } = await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: null,
      limit: 10,
      database: fake.database,
    });

    expect(matches).toEqual([
      {
        kind: CopilotEntityKind.Candidate,
        id: "prof_1",
        label: "Priya Shah",
        sublabel: "Backend engineer",
      },
      {
        kind: CopilotEntityKind.Role,
        id: "role_1",
        label: "Priya's team lead",
        sublabel: null,
      },
      {
        kind: CopilotEntityKind.Assessment,
        id: "asm_1",
        label: "Priya Shah",
        sublabel: "Payments",
      },
      {
        kind: CopilotEntityKind.Lead,
        id: "lead_1",
        label: "Priya Shah",
        sublabel: "Backend Engineer",
      },
      {
        kind: CopilotEntityKind.RoleAssessment,
        id: "ra_1",
        label: "Priya's payments take-home",
        sublabel: "Backend Engineer · Active",
      },
    ]);
  });

  test("scopes every kind to the workspace and matches the query literally", async () => {
    const fake = fakeCopilotDatabase(ALL_ROWS);

    await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: " 100%_off\\ ",
      kinds: null,
      limit: 10,
      database: fake.database,
    });

    expect(fake.queries).toHaveLength(5);
    for (const query of fake.queries) {
      const { params } = renderCondition(query.where);
      expect(params).toContain(ORGANIZATION_ID);
      expect(params).toContain("%100\\%\\_off\\\\%");
    }
  });

  // Profiles are platform-wide, so a candidate is only this workspace's through a lead.
  test("reaches candidates only through the workspace's leads", async () => {
    const fake = fakeCopilotDatabase(ALL_ROWS);

    await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: [CopilotEntityKind.Candidate],
      limit: 10,
      database: fake.database,
    });

    const [query] = fake.queries;
    expect(query?.from).toBe(lead);
    expect(renderCondition(query?.where).sql).toContain(
      '"lead"."organization_id" = $1',
    );
  });

  test("names a lead for its candidate and matches it on the candidate's name", async () => {
    const fake = fakeCopilotDatabase(ALL_ROWS);

    await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: [CopilotEntityKind.Lead],
      limit: 10,
      database: fake.database,
    });

    const [query] = fake.queries;
    expect(query?.from).toBe(lead);
    expect(query?.joins).toContain(role);
    const { sql, params } = renderCondition(query?.where);
    expect(sql).toContain('"lead"."organization_id" = $1');
    expect(sql).toContain('"user"."name" ilike $2');
    expect(params).toEqual([ORGANIZATION_ID, "%priya%"]);
  });

  test("returns no candidates when the workspace holds no lead on them", async () => {
    const fake = fakeCopilotDatabase(new Map());

    const { matches } = await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: [CopilotEntityKind.Candidate],
      limit: 10,
      database: fake.database,
    });

    expect(matches).toEqual([]);
  });

  test("searches only the requested kinds, once each", async () => {
    const fake = fakeCopilotDatabase(ALL_ROWS);

    await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: [CopilotEntityKind.Role, CopilotEntityKind.Role],
      limit: 10,
      database: fake.database,
    });

    expect(fake.queries.map((query) => query.from)).toEqual([role]);
  });

  test("clamps the limit into range and cuts the merged list to it", async () => {
    const tooMany = fakeCopilotDatabase(ALL_ROWS);
    await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: [CopilotEntityKind.Role],
      limit: 500,
      database: tooMany.database,
    });
    expect(tooMany.queries[0]?.limit).toBe(COPILOT_ENTITY_SEARCH_LIMIT_MAX);

    const tooFew = fakeCopilotDatabase(ALL_ROWS);
    const { matches } = await searchCopilotEntities({
      organizationId: ORGANIZATION_ID,
      query: "priya",
      kinds: null,
      limit: 0,
      database: tooFew.database,
    });
    expect(tooFew.queries.every((query) => query.limit === 1)).toBe(true);
    expect(matches.map((match) => match.id)).toEqual(["prof_1"]);
  });
});
