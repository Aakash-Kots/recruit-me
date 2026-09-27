import { describe, expect, test } from "vitest";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { hasUnsavedBriefChanges } from "@/lib/helpers/assessments/has-unsaved-brief-changes";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SAVED: AssessmentBriefDetail = {
  brief: {
    id: "brief-1",
    title: "Build a job queue",
    status: AssessmentBriefStatus.Draft,
    expectedHours: 4,
    deadlineDays: 7,
    stackTags: ["TypeScript", "Postgres"],
    templateRepositoryFullName: null,
    environment: AssessmentEnvironment.Local,
    format: AssessmentFormat.TakeHome,
    timeLimitMinutes: null,
    startWindowHours: null,
    enabledEvals: [AssessmentEval.CodeQuality],
    version: 1,
    criterionCount: 5,
    firstIssuedAt: null,
    updatedAt: new Date("2026-09-12T12:00:00Z"),
  },
  body: "Build it.",
  criteria: [],
};

const UNTOUCHED_DRAFT: BriefEditorDraft = {
  title: "Build a job queue",
  body: "Build it.",
  expectedHours: "4",
  deadlineDays: "7",
  environment: AssessmentEnvironment.Local,
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: "",
  startWindowHours: "",
  stackTags: ["TypeScript", "Postgres"],
  templateRepositoryFullName: "",
};

const SAVED_TIMED: AssessmentBriefDetail = {
  ...SAVED,
  brief: {
    ...SAVED.brief,
    format: AssessmentFormat.Timed,
    timeLimitMinutes: 90,
    startWindowHours: null,
  },
};

const UNTOUCHED_TIMED_DRAFT: BriefEditorDraft = {
  ...UNTOUCHED_DRAFT,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: "90",
  startWindowHours: "",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hasUnsavedBriefChanges", () => {
  test("reads an untouched draft as saved", () => {
    expect(
      hasUnsavedBriefChanges({ saved: SAVED, draft: UNTOUCHED_DRAFT }),
    ).toBe(false);
  });

  test.each<[string, Partial<BriefEditorDraft>]>([
    ["title", { title: "Build a cache" }],
    ["body", { body: "Build it well." }],
    ["expected hours", { expectedHours: "5" }],
    ["cleared expected hours", { expectedHours: "" }],
    ["days to submit", { deadlineDays: "3" }],
    ["environment", { environment: AssessmentEnvironment.Workbench }],
    ["an added tag", { stackTags: ["TypeScript", "Postgres", "Redis"] }],
    ["reordered tags", { stackTags: ["Postgres", "TypeScript"] }],
    ["template repository", { templateRepositoryFullName: "acme/template" }],
    ["format", { format: AssessmentFormat.Timed, timeLimitMinutes: "90" }],
  ])("reads a changed %s as unsaved", (_, patch) => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, ...patch },
      }),
    ).toBe(true);
  });

  test("reads an untouched timed draft with no start window as saved", () => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED_TIMED,
        draft: UNTOUCHED_TIMED_DRAFT,
      }),
    ).toBe(false);
  });

  test.each<[string, Partial<BriefEditorDraft>]>([
    ["time limit", { timeLimitMinutes: "120" }],
    ["start window", { startWindowHours: "48" }],
  ])("reads a changed timed %s as unsaved", (_, patch) => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED_TIMED,
        draft: { ...UNTOUCHED_TIMED_DRAFT, ...patch },
      }),
    ).toBe(true);
  });

  test("ignores leftover timed values on a take-home draft", () => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED,
        draft: {
          ...UNTOUCHED_DRAFT,
          timeLimitMinutes: "90",
          startWindowHours: "24",
        },
      }),
    ).toBe(false);
  });

  test("ignores whitespace the save trims from the title", () => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, title: "  Build a job queue " },
      }),
    ).toBe(false);
  });

  test("treats a blank template field as no template", () => {
    expect(
      hasUnsavedBriefChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, templateRepositoryFullName: "   " },
      }),
    ).toBe(false);
  });

  test("matches a saved template ignoring surrounding whitespace", () => {
    expect(
      hasUnsavedBriefChanges({
        saved: {
          ...SAVED,
          brief: { ...SAVED.brief, templateRepositoryFullName: "acme/template" },
        },
        draft: { ...UNTOUCHED_DRAFT, templateRepositoryFullName: " acme/template " },
      }),
    ).toBe(false);
  });
});
