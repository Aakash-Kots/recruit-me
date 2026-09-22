import { describe, expect, test } from "vitest";
import { HARNESS_COMMITTED_SETTINGS_MARKER } from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AssessmentProvisioningError } from "@/lib/errors/assessments";
import { mergeHarnessSettings } from "@/lib/helpers/harness/merge-harness-settings";
import { renderCommittedClaudeSettings } from "@/lib/helpers/harness/render-committed-claude-settings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const API_ORIGIN = "https://tunnel.example.com";
const HOOK_URL = `${API_ORIGIN}/api/harness/hooks/claude-code`;
const TEMPLATE_HOOK_URL = "https://template.example.com/hook";

const CAPTURE = renderCommittedClaudeSettings({
  apiOrigin: API_ORIGIN,
  repoToken: "v1.repo.token",
  disclosureVersion: AssessmentDisclosureVersion.V4,
});

const TEMPLATE_STOP_GROUP = {
  hooks: [{ type: "command", command: "./scripts/lint.sh" }],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mergeHarnessSettings", () => {
  test("appends capture hooks after the template's own, keeping its other keys", () => {
    const merged = mergeHarnessSettings({
      templateText: JSON.stringify({
        permissions: { allow: ["Bash(bun test)"] },
        hooks: { [ClaudeHookEventName.Stop]: [TEMPLATE_STOP_GROUP] },
      }),
      capture: CAPTURE,
    });

    expect(merged.permissions).toEqual({ allow: ["Bash(bun test)"] });
    expect(merged.$comment).toBe(HARNESS_COMMITTED_SETTINGS_MARKER);
    expect(merged.disableAllHooks).toBe(false);
    const stopGroups = merged.hooks?.[ClaudeHookEventName.Stop];
    expect(stopGroups).toHaveLength(2);
    expect(stopGroups?.[0]).toEqual(TEMPLATE_STOP_GROUP);
    expect(merged.hooks?.[ClaudeHookEventName.UserPromptSubmit]).toHaveLength(
      1,
    );
  });

  test("keeps a template hook on an event capture does not register", () => {
    const merged = mergeHarnessSettings({
      templateText: JSON.stringify({
        hooks: { PreToolUse: [TEMPLATE_STOP_GROUP] },
      }),
      capture: CAPTURE,
    });

    expect(merged.hooks?.PreToolUse).toEqual([TEMPLATE_STOP_GROUP]);
  });

  test("unions the template's http allowlist with the capture endpoint", () => {
    const merged = mergeHarnessSettings({
      templateText: JSON.stringify({
        allowedHttpHookUrls: [TEMPLATE_HOOK_URL],
      }),
      capture: CAPTURE,
    });

    expect(merged.allowedHttpHookUrls).toEqual([TEMPLATE_HOOK_URL, HOOK_URL]);
  });

  test("refuses a template that turns hooks off", () => {
    expect(() =>
      mergeHarnessSettings({
        templateText: JSON.stringify({ disableAllHooks: true }),
        capture: CAPTURE,
      }),
    ).toThrow(AssessmentProvisioningError);
    expect(() =>
      mergeHarnessSettings({
        templateText: JSON.stringify({ allowManagedHooksOnly: true }),
        capture: CAPTURE,
      }),
    ).toThrow(AssessmentProvisioningError);
  });

  test("refuses a template settings file that is not a JSON object", () => {
    expect(() =>
      mergeHarnessSettings({ templateText: "{ not json", capture: CAPTURE }),
    ).toThrow(AssessmentProvisioningError);
    expect(() =>
      mergeHarnessSettings({ templateText: "[]", capture: CAPTURE }),
    ).toThrow(AssessmentProvisioningError);
  });
});
