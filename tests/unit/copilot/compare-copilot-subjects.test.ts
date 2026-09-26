import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotCompareField, CopilotCompareKind } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { compareInputSchema } from "@/lib/schemas";
import type {
  AssessmentBusinessDetail,
  AssessmentDashboard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { CandidatePersonDetail } from "@/lib/types/candidates";
import type { DbOrTransaction } from "@/server/db/client";
import { compareCopilotSubjects } from "@/server/services/copilot/compare-copilot-subjects";

const {
  requireCopilotAssessmentMock,
  loadBusinessAssessmentMock,
  loadBusinessAssessmentDashboardMock,
  findHumanReviewedAssessmentIdsMock,
  loadCandidatePersonMock,
} = vi.hoisted(() => ({
  requireCopilotAssessmentMock: vi.fn(),
  loadBusinessAssessmentMock: vi.fn(),
  loadBusinessAssessmentDashboardMock: vi.fn(),
  findHumanReviewedAssessmentIdsMock: vi.fn(),
  loadCandidatePersonMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/copilot/helpers", () => ({
  requireCopilotAssessment: requireCopilotAssessmentMock,
}));
vi.mock("@/server/services/assessments/load-assessment", () => ({
  loadBusinessAssessment: loadBusinessAssessmentMock,
}));
vi.mock("@/server/services/assessment-activity/load-assessment-dashboard", () => ({
  loadBusinessAssessmentDashboard: loadBusinessAssessmentDashboardMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  findHumanReviewedAssessmentIds: findHumanReviewedAssessmentIdsMock,
}));
vi.mock("@/server/services/candidates/load-candidate-person", () => ({
  loadCandidatePerson: loadCandidatePersonMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const ACTOR_ID = "usr_recruiter";
const NOW = new Date("2026-09-26T12:00:00.000Z");
const DATABASE = { name: "read replica" } as unknown as DbOrTransaction;
const SUBMITTED_AT = new Date("2026-09-24T09:00:00.000Z");

const DETAILS: Record<string, AssessmentBusinessDetail> = {
  asm_v2: {
    id: "asm_v2",
    candidateName: "Priya Shah",
    briefTitle: "Payments service",
    status: AssessmentStatus.Submitted,
    environment: AssessmentEnvironment.Workbench,
    expectedHours: 4,
    milestones: { submittedAt: SUBMITTED_AT },
  } as unknown as AssessmentBusinessDetail,
  asm_v1: {
    id: "asm_v1",
    candidateName: "Sam Okafor",
    briefTitle: "Payments service",
    status: AssessmentStatus.InProgress,
    environment: AssessmentEnvironment.OwnHarness,
    expectedHours: null,
    milestones: { submittedAt: null },
  } as unknown as AssessmentBusinessDetail,
};

const DASHBOARDS: Record<string, AssessmentDashboard> = {
  asm_v2: {
    disclosureVersion: AssessmentDisclosureVersion.V2,
    metrics: { commitCount: 12, pullRequestCount: 1, reviewCount: 3 },
    workbench: {
      kind: WorkbenchDisclosureKind.Available,
      metrics: {
        activeMs: 3 * 60 * 60 * 1_000 + 15 * 60 * 1_000,
        sessionCount: 2,
        promptCount: 40,
        terminalCommandCount: 88,
      },
    },
  } as unknown as AssessmentDashboard,
  asm_v1: {
    disclosureVersion: AssessmentDisclosureVersion.V1,
    metrics: { commitCount: 5, pullRequestCount: 0, reviewCount: 0 },
    workbench: { kind: WorkbenchDisclosureKind.Available, metrics: {} },
  } as unknown as AssessmentDashboard,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function person(
  candidateProfileId: string,
  name: string,
  overrides: Partial<CandidatePersonDetail> = {},
): CandidatePersonDetail {
  return {
    candidate: { candidateProfileId, name },
    githubLogin: null,
    leads: [],
    assessments: [],
    nextCall: null,
    evidence: { verdicts: [], repositories: [], citedEvidence: [] },
    resume: null,
    ...overrides,
  } as unknown as CandidatePersonDetail;
}

function cellsFor(
  rows: { field: CopilotCompareField; cells: unknown[] }[],
  field: CopilotCompareField,
): unknown[] {
  return rows.find((row) => row.field === field)?.cells ?? [];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("compareCopilotSubjects", () => {
  beforeEach(() => {
    requireCopilotAssessmentMock.mockReset().mockResolvedValue({});
    loadBusinessAssessmentMock
      .mockReset()
      .mockImplementation(({ assessmentId }: { assessmentId: string }) =>
        Promise.resolve(DETAILS[assessmentId]),
      );
    loadBusinessAssessmentDashboardMock
      .mockReset()
      .mockImplementation(({ assessmentId }: { assessmentId: string }) =>
        Promise.resolve(DASHBOARDS[assessmentId]),
      );
    findHumanReviewedAssessmentIdsMock
      .mockReset()
      .mockResolvedValue(new Set(["asm_v2"]));
    loadCandidatePersonMock.mockReset();
  });

  test("keeps the columns in the order the ids were given", async () => {
    const comparison = await compareCopilotSubjects({
      organizationId: ORGANIZATION_ID,
      actorUserId: ACTOR_ID,
      kind: CopilotCompareKind.Assessment,
      ids: ["asm_v1", "asm_v2"],
      fields: null,
      now: NOW,
      database: DATABASE,
    });

    expect(comparison.subjects).toEqual([
      { id: "asm_v1", label: "Sam Okafor — Payments service" },
      { id: "asm_v2", label: "Priya Shah — Payments service" },
    ]);
  });

  test("fills assessment facts, and V1 behavioral cells are null with a note", async () => {
    const comparison = await compareCopilotSubjects({
      organizationId: ORGANIZATION_ID,
      actorUserId: ACTOR_ID,
      kind: CopilotCompareKind.Assessment,
      ids: ["asm_v2", "asm_v1"],
      fields: null,
      now: NOW,
      database: DATABASE,
    });

    expect(cellsFor(comparison.rows, CopilotCompareField.ActiveHours)).toEqual([
      { value: 3.3, note: null },
      { value: null, note: expect.stringContaining("V1") },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.PromptCount)).toEqual([
      { value: 40, note: null },
      { value: null, note: expect.stringContaining("V1") },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.CommitCount)).toEqual([
      { value: 12, note: null },
      { value: 5, note: null },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.SubmittedAt)).toEqual([
      { value: SUBMITTED_AT.toISOString(), note: null },
      { value: null, note: "Not submitted." },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.HasHumanReview)).toEqual([
      { value: true, note: null },
      { value: false, note: null },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.ExpectedHours)).toEqual([
      { value: 4, note: null },
      { value: null, note: "The brief has been deleted." },
    ]);
  });

  test("shows only the asked fields, in the kind's own row order", async () => {
    const comparison = await compareCopilotSubjects({
      organizationId: ORGANIZATION_ID,
      actorUserId: ACTOR_ID,
      kind: CopilotCompareKind.Assessment,
      ids: ["asm_v2", "asm_v1"],
      fields: [CopilotCompareField.CommitCount, CopilotCompareField.Status],
      now: NOW,
      database: DATABASE,
    });

    expect(comparison.rows.map((row) => row.field)).toEqual([
      CopilotCompareField.Status,
      CopilotCompareField.CommitCount,
    ]);
  });

  test("one foreign assessment id fails the whole call before anything is read", async () => {
    requireCopilotAssessmentMock.mockImplementation(
      ({ assessmentId }: { assessmentId: string }) =>
        assessmentId === "asm_foreign"
          ? Promise.reject(new Error("No assessment with that id"))
          : Promise.resolve({}),
    );

    await expect(
      compareCopilotSubjects({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        kind: CopilotCompareKind.Assessment,
        ids: ["asm_v2", "asm_foreign"],
        fields: null,
        now: NOW,
        database: DATABASE,
      }),
    ).rejects.toThrow("No assessment with that id");
    expect(loadBusinessAssessmentMock).not.toHaveBeenCalled();
  });

  test("fills candidate facts from each person's page read", async () => {
    const latest = {
      briefTitle: "Payments service",
      status: AssessmentStatus.Submitted,
      milestones: { submittedAt: SUBMITTED_AT },
      updatedAt: new Date("2026-09-25T00:00:00.000Z"),
    } as AssessmentSummary;
    loadCandidatePersonMock.mockImplementation(
      ({ candidateProfileId }: { candidateProfileId: string }) =>
        Promise.resolve(
          candidateProfileId === "prof_1"
            ? person("prof_1", "Priya Shah", {
                leads: [
                  {
                    roleName: "Backend Engineer",
                    stageName: "Onsite",
                    stageIndex: 3,
                    stageCount: 5,
                    daysInStage: 2,
                    status: LeadStatus.Active,
                    updatedAt: new Date("2026-09-20T00:00:00.000Z"),
                  } as CandidatePersonDetail["leads"][number],
                ],
                assessments: [latest],
              })
            : person("prof_2", "Sam Okafor"),
        ),
    );

    const comparison = await compareCopilotSubjects({
      organizationId: ORGANIZATION_ID,
      actorUserId: ACTOR_ID,
      kind: CopilotCompareKind.Candidate,
      ids: ["prof_1", "prof_2"],
      fields: null,
      now: NOW,
      database: DATABASE,
    });

    expect(comparison.subjects.map((subject) => subject.label)).toEqual([
      "Priya Shah",
      "Sam Okafor",
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.Roles)).toEqual([
      {
        value: "Backend Engineer: Onsite (stage 3 of 5, 2 days), active",
        note: null,
      },
      { value: null, note: "In no roles." },
    ]);
    expect(
      cellsFor(comparison.rows, CopilotCompareField.AssessmentsSubmitted),
    ).toEqual([
      { value: 1, note: null },
      { value: 0, note: null },
    ]);
    expect(
      cellsFor(comparison.rows, CopilotCompareField.LatestAssessmentStatus),
    ).toEqual([
      { value: "Payments service: submitted", note: null },
      { value: null, note: "No assessment issued." },
    ]);
    expect(cellsFor(comparison.rows, CopilotCompareField.LastActivity)).toEqual([
      { value: "2026-09-25T00:00:00.000Z", note: null },
      { value: null, note: "No activity recorded." },
    ]);
  });
});

describe("compareInputSchema", () => {
  test("rejects a field the kind does not offer", () => {
    const parsed = compareInputSchema.safeParse({
      kind: CopilotCompareKind.Candidate,
      ids: ["prof_1", "prof_2"],
      fields: [CopilotCompareField.CommitCount],
    });

    expect(parsed.success).toBe(false);
  });

  test("rejects a repeated id", () => {
    const parsed = compareInputSchema.safeParse({
      kind: CopilotCompareKind.Assessment,
      ids: ["asm_1", "asm_1"],
      fields: null,
    });

    expect(parsed.success).toBe(false);
  });

  test("rejects a single subject", () => {
    const parsed = compareInputSchema.safeParse({
      kind: CopilotCompareKind.Assessment,
      ids: ["asm_1"],
      fields: null,
    });

    expect(parsed.success).toBe(false);
  });

  test("accepts the kind's own fields", () => {
    const parsed = compareInputSchema.safeParse({
      kind: CopilotCompareKind.Candidate,
      ids: ["prof_1", "prof_2"],
      fields: [CopilotCompareField.Roles, CopilotCompareField.NextCall],
    });

    expect(parsed.success).toBe(true);
  });
});
