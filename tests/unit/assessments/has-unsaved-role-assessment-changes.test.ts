import { describe, expect, test } from "vitest";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { hasUnsavedRoleAssessmentChanges } from "@/lib/helpers/assessments/has-unsaved-role-assessment-changes";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";
import { buildRoleAssessment } from "../roles/_build-role-fixtures";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SAVED: SavedRoleAssessmentContent = {
  roleAssessment: buildRoleAssessment({
    title: "Build a job queue",
    stackTags: ["TypeScript", "Postgres"],
  }),
  body: "Build it.",
};

const UNTOUCHED_DRAFT: BriefEditorDraft = {
  title: "Build a job queue",
  body: "Build it.",
  stackTags: ["TypeScript", "Postgres"],
  templateRepositoryFullName: "",
  exercises: null,
};

const [TEMPLATE] = SIMULATION_SCENARIO_TEMPLATES;
if (!TEMPLATE) throw new Error("No simulation template to build a fixture from");
const SCENARIO = TEMPLATE.exercise;

const SAVED_SIMULATION: SavedRoleAssessmentContent = {
  roleAssessment: buildRoleAssessment({ title: "Billing call", exercises: [SCENARIO] }),
  body: "",
};

const UNTOUCHED_SIMULATION_DRAFT: BriefEditorDraft = {
  title: "Billing call",
  body: "",
  stackTags: [],
  templateRepositoryFullName: "",
  exercises: [SCENARIO],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hasUnsavedRoleAssessmentChanges", () => {
  test("reads an untouched draft as saved", () => {
    expect(
      hasUnsavedRoleAssessmentChanges({ saved: SAVED, draft: UNTOUCHED_DRAFT }),
    ).toBe(false);
  });

  test.each<[string, Partial<BriefEditorDraft>]>([
    ["title", { title: "Build a cache" }],
    ["body", { body: "Build it well." }],
    ["an added tag", { stackTags: ["TypeScript", "Postgres", "Redis"] }],
    ["reordered tags", { stackTags: ["Postgres", "TypeScript"] }],
    ["template repository", { templateRepositoryFullName: "acme/template" }],
  ])("reads a changed %s as unsaved", (_, patch) => {
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, ...patch },
      }),
    ).toBe(true);
  });

  test("ignores whitespace the save trims from the title", () => {
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, title: "  Build a job queue " },
      }),
    ).toBe(false);
  });

  test("treats a blank template field as no template", () => {
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: SAVED,
        draft: { ...UNTOUCHED_DRAFT, templateRepositoryFullName: "   " },
      }),
    ).toBe(false);
  });

  test("matches a saved template ignoring surrounding whitespace", () => {
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: {
          ...SAVED,
          roleAssessment: { ...SAVED.roleAssessment, templateRepositoryFullName: "acme/template" },
        },
        draft: { ...UNTOUCHED_DRAFT, templateRepositoryFullName: " acme/template " },
      }),
    ).toBe(false);
  });

  // Postgres hands jsonb back with its keys reordered, so only values count.
  test("reads a saved scenario with reordered keys as saved", () => {
    const { persona, type, ...rest } = SCENARIO;
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: SAVED_SIMULATION,
        draft: {
          ...UNTOUCHED_SIMULATION_DRAFT,
          exercises: [{ persona: { ...persona }, ...rest, type }],
        },
      }),
    ).toBe(false);
  });

  test("reads an edited scenario as unsaved", () => {
    expect(
      hasUnsavedRoleAssessmentChanges({
        saved: SAVED_SIMULATION,
        draft: {
          ...UNTOUCHED_SIMULATION_DRAFT,
          exercises: [
            { ...SCENARIO, persona: { ...SCENARIO.persona, name: "Sam Lee" } },
          ],
        },
      }),
    ).toBe(true);
  });
});
