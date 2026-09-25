import { describe, expect, test } from "vitest";
import {
  HARNESS_COMMITTED_SETTINGS_PATH,
  HARNESS_SNAPSHOT_SCRIPT_PATH,
} from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { GitTreeFileMode } from "@/lib/enums/github";
import { buildHarnessCaptureTreeEntries } from "@/lib/helpers/harness/build-harness-capture-tree-entries";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const API_ORIGIN = "https://api.example.com";
const REPO_TOKEN = "v1.repo.token";
const SETTINGS = { hooks: {} };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildHarnessCaptureTreeEntries", () => {
  test("commits the settings and an executable snapshot script from V7", () => {
    const entries = buildHarnessCaptureTreeEntries({
      settings: SETTINGS,
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    expect(entries.map(({ path, mode }) => ({ path, mode }))).toEqual([
      { path: HARNESS_COMMITTED_SETTINGS_PATH, mode: GitTreeFileMode.File },
      { path: HARNESS_SNAPSHOT_SCRIPT_PATH, mode: GitTreeFileMode.Executable },
    ]);
    expect(entries[0]?.content).toBe(`${JSON.stringify(SETTINGS, null, 2)}\n`);
    expect(entries[1]?.content).toMatch(/^#!\/bin\/sh\n/);
    expect(entries[1]?.content).toContain(`Bearer ${REPO_TOKEN}`);
    expect(entries[1]?.content).toContain(
      `${API_ORIGIN}/api/harness/hooks/claude-code/snapshot`,
    );
  });

  test("commits only the settings below V7", () => {
    const entries = buildHarnessCaptureTreeEntries({
      settings: SETTINGS,
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });

    expect(entries.map((entry) => entry.path)).toEqual([
      HARNESS_COMMITTED_SETTINGS_PATH,
    ]);
  });
});
