import { describe, expect, test } from "vitest";
import { PipelineRole } from "@/lib/enums/pipelines";
import { guessPipelineRole } from "@/lib/helpers/pipelines/guess-pipeline-role";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("guessPipelineRole", () => {
  test.each([
    "Senior Backend Engineer",
    "Full-stack developer",
    "Front end lead",
    "iOS",
    "SRE",
    "Head of Engineering",
    "Engineering Manager",
    "Data Engineer",
    "ML Engineer",
    "Product Engineer",
  ])("reads %s as engineering", (name) => {
    expect(guessPipelineRole(name)).toBe(PipelineRole.Engineering);
  });

  test.each([
    ["Product Designer", PipelineRole.Design],
    ["UX researcher", PipelineRole.Design],
    ["Product Manager", PipelineRole.Product],
    ["Senior PM", PipelineRole.Product],
    ["Data Scientist", PipelineRole.Data],
    ["AI researcher", PipelineRole.Data],
    ["SDR, EMEA", PipelineRole.Sales],
    ["Account Executive", PipelineRole.Sales],
    ["Growth marketer", PipelineRole.Marketing],
    ["Technical Recruiter", PipelineRole.People],
    ["Head of People", PipelineRole.People],
    ["Customer Success Manager", PipelineRole.Operations],
    ["Chief of Staff", PipelineRole.Operations],
  ])("reads %s as %s", (name, role) => {
    expect(guessPipelineRole(name)).toBe(role);
  });

  test("matches whole words only", () => {
    expect(guessPipelineRole("Emailer")).toBe(PipelineRole.General);
    expect(guessPipelineRole("npm maintainer")).toBe(PipelineRole.General);
  });

  test("falls back to general when nothing matches", () => {
    expect(guessPipelineRole("Founding team")).toBe(PipelineRole.General);
    expect(guessPipelineRole("")).toBe(PipelineRole.General);
  });
});
