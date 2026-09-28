import { beforeEach, describe, expect, test, vi } from "vitest";
import { COPILOT_MENTION_RESULT_LIMIT } from "@/lib/constants/copilot";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { assessment, roleCandidate, role, roleAssessment } from "@/server/db/schema";
import { searchCopilotMentions } from "@/server/services/copilot/search-copilot-mentions";
import {
  fakeCopilotDatabase,
  type StagedCopilotRows,
} from "./_fake-copilot-database";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const USER_ID = "usr_1";

const CANDIDATE_ROWS = [
  {
    id: "prof_1",
    name: "Priya Shah",
    headline: "Backend engineer",
    lastTouchedAt: new Date("2026-09-22T00:00:00.000Z"),
  },
];

const ASSESSMENT_ROWS = [
  {
    id: "asm_1",
    candidateName: "Priya Shah",
    title: "Payments",
    updatedAt: new Date("2026-09-20T00:00:00.000Z"),
  },
];

const ROLE_CANDIDATE_ROWS = [
  {
    id: "role_candidate_1",
    candidateName: "Priya Shah",
    roleName: "Backend Engineer",
    updatedAt: new Date("2026-09-19T00:00:00.000Z"),
  },
];

const ROWS = new Map<unknown, StagedCopilotRows>([
  // Candidates and role candidates both read from `role_candidate`; only the role candidate query joins the role.
  [roleCandidate, (query) => (query.joins.includes(role) ? ROLE_CANDIDATE_ROWS : CANDIDATE_ROWS)],
  [assessment, ASSESSMENT_ROWS],
  [role, []],
  [roleAssessment, []],
]);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("searchCopilotMentions", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset();
    assertOrganizationMemberMock.mockResolvedValue({});
  });

  test("groups matches by kind in picker order, dropping empty kinds", async () => {
    const fake = fakeCopilotDatabase(ROWS);

    const result = await searchCopilotMentions({
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      query: "priya",
      database: fake.database,
    });

    expect(result).toEqual({
      groups: [
        {
          kind: CopilotEntityKind.Candidate,
          matches: [
            {
              kind: CopilotEntityKind.Candidate,
              id: "prof_1",
              label: "Priya Shah",
              sublabel: "Backend engineer",
            },
          ],
        },
        {
          kind: CopilotEntityKind.Assessment,
          matches: [
            {
              kind: CopilotEntityKind.Assessment,
              id: "asm_1",
              label: "Priya Shah",
              sublabel: "Payments",
            },
          ],
        },
      ],
    });
  });

  // A role candidate's label is its candidate's name, so offering role candidates would list Priya twice.
  test("searches the four mentionable kinds and never role candidates", async () => {
    const fake = fakeCopilotDatabase(ROWS);

    await searchCopilotMentions({
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      query: "priya",
      database: fake.database,
    });

    expect(fake.queries).toHaveLength(4);
    expect(fake.queries.map((query) => query.from)).toEqual(
      expect.arrayContaining([roleCandidate, role, assessment, roleAssessment]),
    );
    expect(
      fake.queries.some(
        (query) => query.from === roleCandidate && query.joins.includes(role),
      ),
    ).toBe(false);
  });

  test("caps each kind separately", async () => {
    const fake = fakeCopilotDatabase(ROWS);

    await searchCopilotMentions({
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      query: "",
      database: fake.database,
    });

    expect(
      fake.queries.every(
        (query) => query.limit === COPILOT_MENTION_RESULT_LIMIT,
      ),
    ).toBe(true);
  });

  test("checks membership before searching and stops for an outsider", async () => {
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );
    const fake = fakeCopilotDatabase(ROWS);

    await expect(
      searchCopilotMentions({
        organizationId: ORGANIZATION_ID,
        userId: USER_ID,
        query: "priya",
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(OrganizationMembershipRequiredError);
    expect(assertOrganizationMemberMock).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      database: fake.database,
    });
    expect(fake.queries).toHaveLength(0);
  });
});
