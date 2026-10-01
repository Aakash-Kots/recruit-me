import { describe, expect, test, vi } from "vitest";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotToolName } from "@/lib/enums/copilot";
import {
  CopilotEntityNotFoundError,
  CopilotToolUnavailableError,
} from "@/lib/errors/copilot";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import { assessment } from "@/server/db/schema";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
} from "./_fake-copilot-database";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeAssessmentRow = {
  id: string;
  organizationId: string;
  kind: AssessmentKind;
  environment: AssessmentEnvironment;
  status: AssessmentStatus;
  disclosureVersion: number | null;
};

type BuiltTools = {
  fake: FakeCopilotDatabase;
  tools: ToolDefinition<CopilotToolName>[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const ASSESSMENT_ID = "asm_1";

const CONTEXT: ToolExecutionContext = { callId: "call_1" };

const BEHAVIORAL_TOOLS = [
  CopilotToolName.ListPrompts,
  CopilotToolName.ListAgentSessions,
  CopilotToolName.GetTranscriptWindow,
  CopilotToolName.ListTerminalCommands,
  CopilotToolName.ResolveEvidence,
  CopilotToolName.SearchActivity,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function assessmentRow(
  overrides: Partial<FakeAssessmentRow> = {},
): FakeAssessmentRow {
  return {
    id: ASSESSMENT_ID,
    organizationId: ORGANIZATION_ID,
    kind: AssessmentKind.Code,
    environment: AssessmentEnvironment.Workbench,
    status: AssessmentStatus.Submitted,
    disclosureVersion: AssessmentDisclosureVersion.V5,
    ...overrides,
  };
}

// The fake answers the scope lookup with whatever rows are staged, standing in for
// the org filter: an empty list is an id this workspace does not own.
function buildTools(rows: FakeAssessmentRow[]): BuiltTools {
  const fake = fakeCopilotDatabase(new Map<unknown, unknown[]>([[assessment, rows]]));
  const tools = buildAssessmentTools({
    organizationId: ORGANIZATION_ID,
    actorUserId: "usr_1",
    database: fake.database,
  });
  return { fake, tools };
}

function toolNamed(
  tools: ToolDefinition<CopilotToolName>[],
  name: CopilotToolName,
): ToolDefinition<CopilotToolName> {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`no tool named ${name}`);
  return tool;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAssessmentTools", () => {
  test("registers all nine tools regardless of any assessment", () => {
    const { tools } = buildTools([]);

    expect(tools).toHaveLength(9);
    expect(
      tools.some((tool) => tool.name === CopilotToolName.SearchWorkspace),
    ).toBe(false);
  });

  test("every tool refuses an assessment id the workspace does not own", async () => {
    const { fake, tools } = buildTools([]);

    for (const tool of tools) {
      await expect(
        tool.execute({ assessmentId: "asm_foreign" }, CONTEXT),
      ).rejects.toThrow(CopilotEntityNotFoundError);
    }
    expect(fake.queries.every((query) => query.from === assessment)).toBe(true);
    expect(renderCondition(fake.queries[0]?.where).params).toEqual([
      "asm_foreign",
      ORGANIZATION_ID,
    ]);
  });

  test("behavioral tools explain themselves on an assessment without disclosure", async () => {
    const { fake, tools } = buildTools([
      assessmentRow({ disclosureVersion: AssessmentDisclosureVersion.V1 }),
    ]);

    for (const name of BEHAVIORAL_TOOLS) {
      await expect(
        toolNamed(tools, name).execute(
          { assessmentId: ASSESSMENT_ID },
          CONTEXT,
        ),
      ).rejects.toThrow(CopilotToolUnavailableError);
    }
    expect(fake.queries.every((query) => query.from === assessment)).toBe(true);
  });

  test("list_commits answers for a local assessment", async () => {
    const { tools } = buildTools([
      assessmentRow({
        environment: AssessmentEnvironment.Local,
        disclosureVersion: null,
      }),
    ]);

    await expect(
      toolNamed(tools, CopilotToolName.ListCommits).execute(
        {
          assessmentId: ASSESSMENT_ID,
          cursor: null,
          limit: null,
        },
        CONTEXT,
      ),
    ).resolves.toEqual({ commits: [], nextCursor: null, totalCount: 0 });
  });
});
