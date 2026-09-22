import { describe, expect, test } from "vitest";
import { HARNESS_CAPTURE_CONFIG_PATHS } from "@/lib/constants/harness";
import { buildCaptureConfigHistoryQuery } from "@/lib/helpers/github/build-capture-config-history-query";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCaptureConfigHistoryQuery", () => {
  const { query, variables } = buildCaptureConfigHistoryQuery({
    ownerLogin: "acme",
    repositoryName: "assessment-repo",
    qualifiedRef: "refs/heads/main",
    captureSettingsSha: "settings",
  });

  test("one aliased path-filtered history per capture config path", () => {
    HARNESS_CAPTURE_CONFIG_PATHS.forEach((path, index) => {
      expect(query).toContain(`path${index}: history(`);
      expect(variables[`path${index}`]).toBe(path);
    });
  });

  test("paths and the baseline travel as variables, never interpolated", () => {
    HARNESS_CAPTURE_CONFIG_PATHS.forEach((path) => {
      expect(query).not.toContain(path);
    });
    expect(query).not.toContain("settings");
    expect(variables.baselineSha).toBe("settings");
  });
});
