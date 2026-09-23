import { describe, expect, test } from "vitest";
import { PipelineRole } from "@/lib/enums/pipelines";
import { toPipelineRole } from "@/lib/helpers/pipelines/to-pipeline-role";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPipelineRole", () => {
  test("reads a stored role back as the enum", () => {
    expect(toPipelineRole("design")).toBe(PipelineRole.Design);
  });

  test("defaults an unclassified row to general", () => {
    expect(toPipelineRole(null)).toBe(PipelineRole.General);
  });

  test("defaults an unknown value to general", () => {
    expect(toPipelineRole("astronaut")).toBe(PipelineRole.General);
  });
});
