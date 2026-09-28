import { describe, expect, test, vi } from "vitest";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import type { CopilotEntityRef } from "@/lib/schemas";
import { assessment, roleCandidate, role } from "@/server/db/schema";
import { resolveCopilotFocus } from "@/server/services/copilot/resolve-copilot-focus";
import {
  fakeCopilotDatabase,
  renderCondition,
} from "./_fake-copilot-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";

// The fake answers with only the rows the workspace owns, as the org filter would.
const OWNED_ROWS = new Map<unknown, unknown[]>([
  [
    assessment,
    [
      {
        id: "asm_1",
        candidateName: "Priya Shah",
        title: "Payments",
        updatedAt: new Date("2026-09-20T00:00:00.000Z"),
      },
    ],
  ],
  [
    roleCandidate,
    [
      {
        id: "prof_1",
        name: "Priya Shah",
        headline: null,
        lastTouchedAt: null,
      },
    ],
  ],
  [
    role,
    [
      {
        id: "role_1",
        name: "Staff Engineer",
        updatedAt: new Date("2026-09-21T00:00:00.000Z"),
      },
    ],
  ],
]);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCopilotFocus", () => {
  test("keeps the caller's order, drops foreign and duplicate refs, and labels from the database", async () => {
    const refs: CopilotEntityRef[] = [
      { kind: CopilotEntityKind.Role, id: "role_1" },
      { kind: CopilotEntityKind.Assessment, id: "asm_foreign" },
      { kind: CopilotEntityKind.Assessment, id: "asm_1" },
      { kind: CopilotEntityKind.Role, id: "role_1" },
      { kind: CopilotEntityKind.Candidate, id: "prof_1" },
    ];
    const fake = fakeCopilotDatabase(OWNED_ROWS);

    const entities = await resolveCopilotFocus({
      organizationId: ORGANIZATION_ID,
      refs,
      database: fake.database,
    });

    expect(entities).toEqual([
      {
        kind: CopilotEntityKind.Role,
        id: "role_1",
        label: "Staff Engineer",
        sublabel: null,
      },
      {
        kind: CopilotEntityKind.Assessment,
        id: "asm_1",
        label: "Priya Shah",
        sublabel: "Payments",
      },
      {
        kind: CopilotEntityKind.Candidate,
        id: "prof_1",
        label: "Priya Shah",
        sublabel: null,
      },
    ]);
  });

  test("looks each kind up once, scoped to the workspace, by its unique ids", async () => {
    const fake = fakeCopilotDatabase(OWNED_ROWS);

    await resolveCopilotFocus({
      organizationId: ORGANIZATION_ID,
      refs: [
        { kind: CopilotEntityKind.Assessment, id: "asm_1" },
        { kind: CopilotEntityKind.Assessment, id: "asm_2" },
        { kind: CopilotEntityKind.Assessment, id: "asm_1" },
      ],
      database: fake.database,
    });

    expect(fake.queries).toHaveLength(1);
    const [query] = fake.queries;
    expect(query?.from).toBe(assessment);
    expect(query?.limit).toBe(2);
    expect(renderCondition(query?.where).params).toEqual(
      expect.arrayContaining([ORGANIZATION_ID, "asm_1", "asm_2"]),
    );
  });

  test("runs no query when nothing is pinned", async () => {
    const fake = fakeCopilotDatabase(OWNED_ROWS);

    const entities = await resolveCopilotFocus({
      organizationId: ORGANIZATION_ID,
      refs: [],
      database: fake.database,
    });

    expect(entities).toEqual([]);
    expect(fake.queries).toEqual([]);
  });
});
