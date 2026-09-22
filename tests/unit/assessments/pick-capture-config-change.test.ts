import { describe, expect, test } from "vitest";
import { pickCaptureConfigChange } from "@/lib/helpers/assessments/pick-capture-config-change";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETTINGS_SHA = "settings";
const BASELINE_AT = "2026-09-01T00:00:00Z";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickCaptureConfigChange", () => {
  test("the settings commit alone is no change", () => {
    expect(
      pickCaptureConfigChange({
        commits: [{ oid: SETTINGS_SHA, committedDate: BASELINE_AT }],
        captureSettingsSha: SETTINGS_SHA,
        baselineCommittedAt: BASELINE_AT,
      }),
    ).toBeNull();
  });

  test("a template commit before the baseline is no change", () => {
    expect(
      pickCaptureConfigChange({
        commits: [{ oid: "template", committedDate: "2026-08-20T00:00:00Z" }],
        captureSettingsSha: SETTINGS_SHA,
        baselineCommittedAt: BASELINE_AT,
      }),
    ).toBeNull();
  });

  test("the newest post-baseline commit across every path is the change", () => {
    expect(
      pickCaptureConfigChange({
        commits: [
          { oid: SETTINGS_SHA, committedDate: BASELINE_AT },
          { oid: "older-edit", committedDate: "2026-09-02T00:00:00Z" },
          { oid: "hooks-edit", committedDate: "2026-09-03T00:00:00Z" },
        ],
        captureSettingsSha: SETTINGS_SHA,
        baselineCommittedAt: BASELINE_AT,
      }),
    ).toEqual({
      sha: "hooks-edit",
      modifiedAt: new Date("2026-09-03T00:00:00Z"),
    });
  });

  test("nothing is judged when the ref cannot reach the baseline", () => {
    expect(
      pickCaptureConfigChange({
        commits: [{ oid: "edit", committedDate: "2026-09-03T00:00:00Z" }],
        captureSettingsSha: SETTINGS_SHA,
        baselineCommittedAt: null,
      }),
    ).toBeNull();
  });
});
