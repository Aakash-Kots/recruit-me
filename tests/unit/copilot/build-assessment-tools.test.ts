import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_QUERY_UNAVAILABLE_SENTENCES } from "@/lib/constants/capture";
import { COPILOT_TOOL_RESULT_MAX_CHARS } from "@/lib/constants/copilot";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
} from "@/lib/enums/capture-query";
import { CopilotToolName } from "@/lib/enums/copilot";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import {
  CopilotEntityNotFoundError,
  CopilotToolUnavailableError,
} from "@/lib/errors/copilot";
import { toCaptureQueryUnavailable } from "@/lib/helpers/capture-query/to-capture-query-unavailable";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type {
  AssessmentBusinessDetail,
  AssessmentDashboard,
} from "@/lib/types/assessments";
import type { CaptureView } from "@/lib/types/capture-query";
import { assessment } from "@/server/db/schema";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { resolveAssessmentEvidence } from "@/server/services/assessment-activity/resolve-assessment-evidence";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { loadLatestCaptureView } from "@/server/services/capture-query/load-latest-capture-view";
import { resolveEvidence } from "@/server/services/capture-query/resolve-evidence";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import { listAgentSessions } from "@/server/services/workbench/list-agent-sessions";
import { listBusinessWorkbenchTerminalCommands } from "@/server/services/workbench/list-business-workbench-terminal-commands";
import { listWorkbenchPromptViews } from "@/server/services/workbench/list-workbench-prompt-views";
import {
  session,
  SESSION_ID,
  toCaptureView,
  turn,
} from "../capture-query/_capture-view-fixtures";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
} from "./_fake-copilot-database";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({}));
vi.mock("@/server/services/capture-query/load-latest-capture-view", () => ({
  loadLatestCaptureView: vi.fn(),
}));
vi.mock("@/server/services/capture-query/resolve-evidence", () => ({
  resolveEvidence: vi.fn(),
}));
vi.mock("@/server/services/capture/load-capture-bodies", () => ({
  loadCaptureBodies: vi.fn(),
}));
vi.mock(
  "@/server/services/assessment-activity/resolve-assessment-evidence",
  () => ({ resolveAssessmentEvidence: vi.fn() }),
);
vi.mock("@/server/services/assessments/load-assessment", () => ({
  loadBusinessAssessment: vi.fn(),
}));
vi.mock(
  "@/server/services/assessment-activity/load-assessment-dashboard",
  () => ({ loadBusinessAssessmentDashboard: vi.fn() }),
);
vi.mock("@/server/services/workbench/list-agent-sessions", () => ({
  listAgentSessions: vi.fn(),
}));
vi.mock(
  "@/server/services/workbench/list-business-workbench-terminal-commands",
  () => ({ listBusinessWorkbenchTerminalCommands: vi.fn() }),
);
vi.mock("@/server/services/workbench/list-workbench-prompt-views", () => ({
  listWorkbenchPromptViews: vi.fn(),
}));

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
  CopilotToolName.ListTurns,
  CopilotToolName.GetWindow,
  CopilotToolName.ListChanges,
  CopilotToolName.ListPrompts,
  CopilotToolName.ListAgentSessions,
  CopilotToolName.GetTranscriptWindow,
  CopilotToolName.ListTerminalCommands,
  CopilotToolName.ResolveEvidence,
  CopilotToolName.SearchActivity,
];

const LIST_TURNS_INPUT = {
  assessmentId: ASSESSMENT_ID,
  agentSessionKey: null,
  from: null,
  to: null,
  outcomes: null,
  intents: null,
  pathTouched: null,
  planMode: null,
  verification: null,
  failedVerificationAfter: null,
  cursor: null,
  limit: null,
};

const LIST_CHANGES_INPUT = {
  assessmentId: ASSESSMENT_ID,
  path: null,
  cursor: null,
  limit: null,
};

const LONG_TEXT =
  "the candidate asked the agent to refactor the limiter ".repeat(20);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A get_window input over a turn range. */
function windowInput(fromTurnKey: string, toTurnKey: string | null) {
  return {
    assessmentId: ASSESSMENT_ID,
    fromTurnKey,
    toTurnKey,
    from: null,
    to: null,
    includePatches: false,
    cursor: null,
  };
}

/** A view of one session running the given number of back-to-back turns. */
function toTurnsView(turnCount: number): Promise<CaptureView> {
  return toCaptureView({
    sessions: [session({ id: SESSION_ID })],
    turns: Array.from({ length: turnCount }, (_, index) =>
      turn({ id: `t${index}`, start: index * 10, end: index * 10 + 5 }),
    ),
  });
}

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
  const fake = fakeCopilotDatabase(
    new Map<unknown, unknown[]>([[assessment, rows]]),
  );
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
  beforeEach(() => {
    vi.mocked(loadLatestCaptureView)
      .mockReset()
      .mockResolvedValue(
        toCaptureQueryUnavailable(CaptureQueryUnavailableReason.RecordNotReady),
      );
    vi.mocked(resolveEvidence).mockReset().mockResolvedValue([]);
    vi.mocked(loadCaptureBodies)
      .mockReset()
      .mockImplementation(
        async ({ sha256s }) =>
          new Map(sha256s.map((sha256) => [sha256, `${sha256} ${LONG_TEXT}`])),
      );
    vi.mocked(resolveAssessmentEvidence)
      .mockReset()
      .mockImplementation(async ({ keys }) =>
        keys.map((key) => ({ kind: EvalCitationKind.Unresolved, key })),
      );
    vi.mocked(listAgentSessions).mockReset().mockResolvedValue([]);
    vi.mocked(listWorkbenchPromptViews).mockReset().mockResolvedValue([]);
    vi.mocked(listBusinessWorkbenchTerminalCommands)
      .mockReset()
      .mockResolvedValue({ commands: [] } as unknown as Awaited<
        ReturnType<typeof listBusinessWorkbenchTerminalCommands>
      >);
    vi.mocked(loadBusinessAssessment)
      .mockReset()
      .mockResolvedValue({
        briefTitle: "Payments service",
        milestones: {},
      } as unknown as AssessmentBusinessDetail);
    vi.mocked(loadBusinessAssessmentDashboard)
      .mockReset()
      .mockResolvedValue({
        disclosureVersion: AssessmentDisclosureVersion.V5,
        metrics: { commitCount: 0, pullRequestCount: 0 },
        workbench: { kind: WorkbenchDisclosureKind.NoActivity },
      } as unknown as AssessmentDashboard);
  });

  test("registers all twelve tools regardless of any assessment", () => {
    const { tools } = buildTools([]);

    expect(tools).toHaveLength(12);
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
    expect(loadLatestCaptureView).not.toHaveBeenCalled();
  });

  test("session tools refuse an attempt in progress, and the overview says why", async () => {
    const { tools } = buildTools([
      assessmentRow({ status: AssessmentStatus.InProgress }),
    ]);
    const sentence =
      CAPTURE_QUERY_UNAVAILABLE_SENTENCES[
        CaptureQueryUnavailableReason.NotSubmitted
      ];

    for (const name of BEHAVIORAL_TOOLS) {
      await expect(
        toolNamed(tools, name).execute(
          { assessmentId: ASSESSMENT_ID },
          CONTEXT,
        ),
      ).rejects.toThrow(sentence);
    }
    await expect(
      toolNamed(tools, CopilotToolName.GetAssessmentOverview).execute(
        { assessmentId: ASSESSMENT_ID },
        CONTEXT,
      ),
    ).resolves.toMatchObject({
      capture: { reason: CaptureQueryUnavailableReason.NotSubmitted },
    });
    expect(loadLatestCaptureView).not.toHaveBeenCalled();
  });

  test("the overview carries no capture block without behavioral disclosure", async () => {
    const { tools } = buildTools([
      assessmentRow({ disclosureVersion: AssessmentDisclosureVersion.V1 }),
    ]);

    await expect(
      toolNamed(tools, CopilotToolName.GetAssessmentOverview).execute(
        { assessmentId: ASSESSMENT_ID },
        CONTEXT,
      ),
    ).resolves.toMatchObject({ capture: null });
  });

  test.each([
    CaptureQueryUnavailableReason.NoCaptureScope,
    CaptureQueryUnavailableReason.RecordNotReady,
  ])(
    "with %s the new tools say so, and search and resolve fall back",
    async (reason) => {
      vi.mocked(loadLatestCaptureView).mockResolvedValue(
        toCaptureQueryUnavailable(reason),
      );
      const { tools } = buildTools([assessmentRow()]);
      const unavailable = { kind: CaptureQueryResultKind.Unavailable, reason };

      await expect(
        toolNamed(tools, CopilotToolName.ListTurns).execute(
          LIST_TURNS_INPUT,
          CONTEXT,
        ),
      ).resolves.toMatchObject(unavailable);
      await expect(
        toolNamed(tools, CopilotToolName.GetWindow).execute(
          windowInput("E:t0", null),
          CONTEXT,
        ),
      ).resolves.toMatchObject(unavailable);
      await expect(
        toolNamed(tools, CopilotToolName.ListChanges).execute(
          LIST_CHANGES_INPUT,
          CONTEXT,
        ),
      ).resolves.toMatchObject(unavailable);
      await expect(
        toolNamed(tools, CopilotToolName.ListAgentSessions).execute(
          { assessmentId: ASSESSMENT_ID },
          CONTEXT,
        ),
      ).resolves.toMatchObject({
        sessions: unavailable,
        transcriptSessions: [],
      });
      await expect(
        toolNamed(tools, CopilotToolName.SearchActivity).execute(
          { assessmentId: ASSESSMENT_ID, query: "limiter", limit: null },
          CONTEXT,
        ),
      ).resolves.toEqual({ hits: [], truncated: false });
      await toolNamed(tools, CopilotToolName.ResolveEvidence).execute(
        { assessmentId: ASSESSMENT_ID, keys: ["E:t0"] },
        CONTEXT,
      );

      expect(resolveEvidence).not.toHaveBeenCalled();
      expect(resolveAssessmentEvidence).toHaveBeenCalledWith(
        expect.objectContaining({ keys: ["E:t0"] }),
      );
    },
  );

  test("a turn's tools load the session record once", async () => {
    vi.mocked(loadLatestCaptureView).mockResolvedValue({
      kind: CaptureQueryResultKind.Available,
      value: await toTurnsView(3),
    });
    const { tools } = buildTools([assessmentRow()]);

    await toolNamed(tools, CopilotToolName.ListTurns).execute(
      LIST_TURNS_INPUT,
      CONTEXT,
    );
    await toolNamed(tools, CopilotToolName.ListChanges).execute(
      LIST_CHANGES_INPUT,
      CONTEXT,
    );

    expect(loadLatestCaptureView).toHaveBeenCalledTimes(1);
  });

  test("list_turns shows prompt previews, not hashes or cursors", async () => {
    vi.mocked(loadLatestCaptureView).mockResolvedValue({
      kind: CaptureQueryResultKind.Available,
      value: await toTurnsView(2),
    });
    const { tools } = buildTools([assessmentRow()]);

    const page = await toolNamed(tools, CopilotToolName.ListTurns).execute(
      LIST_TURNS_INPUT,
      CONTEXT,
    );

    expect(page).toMatchObject({
      kind: CaptureQueryResultKind.Available,
      totalCount: 2,
      turns: [
        { key: "E:t0", promptPreview: expect.stringMatching(/^prompt-t0 /) },
        { key: "E:t1", promptPreview: expect.stringMatching(/^prompt-t1 /) },
      ],
    });
    expect(JSON.stringify(page)).not.toContain('"cursor"');
    expect(JSON.stringify(page)).not.toContain("promptSha256");
  });

  test("a 200-turn window fits the tool result cap and pages on", async () => {
    vi.mocked(loadLatestCaptureView).mockResolvedValue({
      kind: CaptureQueryResultKind.Available,
      value: await toTurnsView(200),
    });
    const { tools } = buildTools([assessmentRow()]);

    const window = await toolNamed(tools, CopilotToolName.GetWindow).execute(
      windowInput("E:t0", "E:t199"),
      CONTEXT,
    );

    expect(JSON.stringify(window).length).toBeLessThanOrEqual(
      COPILOT_TOOL_RESULT_MAX_CHARS,
    );
    expect(window).toMatchObject({
      kind: CaptureQueryResultKind.Available,
      truncated: true,
      nextCursor: expect.any(String),
    });
  });

  test("search_activity reads the session record when it is ready", async () => {
    vi.mocked(loadLatestCaptureView).mockResolvedValue({
      kind: CaptureQueryResultKind.Available,
      value: await toTurnsView(2),
    });
    const { tools } = buildTools([assessmentRow()]);

    const results = await toolNamed(
      tools,
      CopilotToolName.SearchActivity,
    ).execute(
      { assessmentId: ASSESSMENT_ID, query: "prompt-t1", limit: null },
      CONTEXT,
    );

    expect(results).toMatchObject({
      truncated: false,
      hits: [{ key: "E:t1", at: expect.any(String) }],
    });
    expect(listWorkbenchPromptViews).not.toHaveBeenCalled();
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
