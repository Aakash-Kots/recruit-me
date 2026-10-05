import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { HARNESS_CLAUDE_HOOK_EVENTS } from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeHookEventName,
  HarnessHookTransport,
  HarnessRouteSegment,
} from "@/lib/enums/harness";
import { renderClaudeSetupScript } from "../../../server/lib/helpers/harness/render-claude-setup-script";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const API_ORIGIN = "https://tunnel.example.com";
const SETUP_TOKEN = "v1.setup.token";
const RUNTIME_PUSH_TOKEN = "v1.push.token";
const EXPECTED_HOOK_URL = `${API_ORIGIN}/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The script never overwrites an existing settings file, so its emit_settings
// heredoc is run in isolation with the two runtime vars set — the same way the
// script itself invokes it — to assert the settings file it writes is expanded.
function runEmitSettings(script: string): string {
  const match = script.match(
    /emit_settings\(\) \{[\s\S]*?\nHOOK_SETTINGS_EOF\n\}/,
  );
  if (!match) throw new Error("emit_settings function not found in script");

  return execFileSync(
    "sh",
    [
      "-c",
      `${match[0]}\nPUSH_TOKEN="${RUNTIME_PUSH_TOKEN}" HOOK_URL="${EXPECTED_HOOK_URL}" emit_settings`,
    ],
    { encoding: "utf8" },
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderClaudeSetupScript", () => {
  test("expands the runtime vars into the written http settings", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Http,
    });

    const settings = runEmitSettings(script);
    expect(settings).not.toContain("$HOOK_URL");
    expect(settings).not.toContain("$PUSH_TOKEN");

    const parsed = JSON.parse(settings);
    expect(parsed.allowedHttpHookUrls).toEqual([EXPECTED_HOOK_URL]);
    const hook = parsed.hooks[ClaudeHookEventName.UserPromptSubmit][0].hooks[0];
    expect(hook.url).toBe(EXPECTED_HOOK_URL);
    expect(hook.headers.Authorization).toBe(`Bearer ${RUNTIME_PUSH_TOKEN}`);
  });

  test("writes SessionStart as a command hook even on the http transport", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Http,
    });

    const parsed = JSON.parse(runEmitSettings(script));
    const hook = parsed.hooks[ClaudeHookEventName.SessionStart][0].hooks[0];
    expect(hook.type).toBe(HarnessHookTransport.Command);
    expect(hook.async).toBe(true);
    expect(hook.command).toContain(`Bearer ${RUNTIME_PUSH_TOKEN}`);
    expect(hook.command).toContain(EXPECTED_HOOK_URL);
  });

  test("leaves the Cursor host expansion for the hook's shell, not the installer's", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Command,
    });

    const parsed = JSON.parse(runEmitSettings(script));
    const hook = parsed.hooks[ClaudeHookEventName.SessionStart][0].hooks[0];
    expect(hook.command).toContain("${CURSOR_VERSION:+cursor}");
  });

  test("expands the runtime vars into the command transport", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Command,
    });

    const settings = runEmitSettings(script);
    expect(settings).not.toContain("$HOOK_URL");
    expect(settings).not.toContain("$PUSH_TOKEN");

    const parsed = JSON.parse(settings);
    const hook = parsed.hooks.SessionStart[0].hooks[0];
    expect(hook.command).toContain(`Bearer ${RUNTIME_PUSH_TOKEN}`);
    expect(hook.command).toContain(EXPECTED_HOOK_URL);
  });

  test("registers only the hooks the assessment's disclosure version promised", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Http,
    });

    const parsed = JSON.parse(runEmitSettings(script));
    const promised = HARNESS_CLAUDE_HOOK_EVENTS.filter(
      (registration) =>
        registration.sinceDisclosureVersion <= AssessmentDisclosureVersion.V4,
    ).map((registration) => registration.event);
    expect(Object.keys(parsed.hooks).toSorted()).toEqual(promised.toSorted());
    expect(parsed.hooks[ClaudeHookEventName.SubagentStop]).toBeUndefined();
  });

  test("registers the full hook set from disclosure V5, without the edit ledger", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      transport: HarnessHookTransport.Http,
    });

    const parsed = JSON.parse(runEmitSettings(script));
    expect(Object.keys(parsed.hooks)).toHaveLength(
      new Set(HARNESS_CLAUDE_HOOK_EVENTS.map(({ event }) => event)).size - 1,
    );
    expect(parsed.hooks[ClaudeHookEventName.PreToolUse]).toBeUndefined();
  });

  test("registers every hook from disclosure V6", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V6,
      transport: HarnessHookTransport.Http,
    });

    const parsed = JSON.parse(runEmitSettings(script));
    expect(Object.keys(parsed.hooks)).toHaveLength(
      new Set(HARNESS_CLAUDE_HOOK_EVENTS.map(({ event }) => event)).size,
    );
  });

  test("never emits the push token in the served script text", () => {
    const script = renderClaudeSetupScript({
      apiOrigin: API_ORIGIN,
      setupToken: SETUP_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
      transport: HarnessHookTransport.Http,
    });

    expect(script).not.toContain(RUNTIME_PUSH_TOKEN);
    expect(script).toContain("$PUSH_TOKEN");
  });
});
