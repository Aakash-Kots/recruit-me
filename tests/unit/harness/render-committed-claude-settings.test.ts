import { describe, expect, test } from "vitest";
import {
  HARNESS_CLAUDE_HOOK_EVENTS,
  HARNESS_COMMITTED_SETTINGS_MARKER,
  HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
  HARNESS_SNAPSHOT_SCRIPT_PATH,
  HARNESS_SNAPSHOT_TOOL_MATCHER,
  HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS,
} from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeEditToolName,
  ClaudeHookEventName,
  ClaudeNotificationType,
  HarnessHookTransport,
  HarnessRouteSegment,
  SnapshotBoundary,
} from "@/lib/enums/harness";
import { renderCommittedClaudeSettings } from "@/lib/helpers/harness/render-committed-claude-settings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const API_ORIGIN = "https://api.example.com";
const REPO_TOKEN = "v1.repo.token";
const HOOK_URL = `${API_ORIGIN}/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}`;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderCommittedClaudeSettings", () => {
  test("carries the marker, forces hooks on, and allowlists the hook url", () => {
    const settings = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
    });

    expect(settings.$comment).toBe(HARNESS_COMMITTED_SETTINGS_MARKER);
    expect(settings.disableAllHooks).toBe(false);
    expect(settings.allowedHttpHookUrls).toEqual([HOOK_URL]);
  });

  test("registers SessionStart as a Cursor-tagged command and the rest over http", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
    });

    const sessionStart = hooks[ClaudeHookEventName.SessionStart]?.[0]?.hooks[0];
    if (sessionStart?.type !== HarnessHookTransport.Command) {
      throw new Error("expected a command SessionStart hook");
    }
    expect(sessionStart.command).toContain(`Bearer ${REPO_TOKEN}`);
    expect(sessionStart.command).toContain(
      "X-Harness-Host: ${CURSOR_VERSION:+cursor}",
    );
    expect(sessionStart.command).toContain("|| true");

    const prompt = hooks[ClaudeHookEventName.UserPromptSubmit]?.[0]?.hooks[0];
    expect(prompt).toMatchObject({
      type: HarnessHookTransport.Http,
      url: HOOK_URL,
      headers: { Authorization: `Bearer ${REPO_TOKEN}` },
    });
  });

  test("registers exactly the events the stamped disclosure covers", () => {
    const ownHarness = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V4,
    });
    const fullHookSet = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V5,
    });
    const editLedger = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });
    const uncovered = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V2,
    });

    expect(Object.keys(ownHarness.hooks)).toEqual(
      HARNESS_CLAUDE_HOOK_EVENTS.filter(
        (registration) =>
          registration.sinceDisclosureVersion <= AssessmentDisclosureVersion.V4,
      ).map((registration) => registration.event),
    );
    expect(ownHarness.hooks[ClaudeHookEventName.SubagentStop]).toBeUndefined();
    expect(Object.keys(fullHookSet.hooks)).toEqual(
      HARNESS_CLAUDE_HOOK_EVENTS.filter(
        (registration) =>
          registration.sinceDisclosureVersion <= AssessmentDisclosureVersion.V5,
      ).map((registration) => registration.event),
    );
    expect(fullHookSet.hooks[ClaudeHookEventName.PreToolUse]).toBeUndefined();
    expect(Object.keys(editLedger.hooks)).toEqual([
      ...new Set(
        HARNESS_CLAUDE_HOOK_EVENTS.map((registration) => registration.event),
      ),
    ]);
    expect(uncovered.hooks).toEqual({});
  });

  test("narrows Notification to the prompts that wait on the candidate", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V5,
    });

    expect(hooks[ClaudeHookEventName.Notification]?.[0]?.matcher).toBe(
      Object.values(ClaudeNotificationType).join("|"),
    );
    expect(hooks[ClaudeHookEventName.Stop]?.[0]?.matcher).toBeUndefined();
  });

  test("registers PreToolUse from V6 as an async command on the edit tools only", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });

    const [preToolUse] = hooks[ClaudeHookEventName.PreToolUse] ?? [];
    expect(preToolUse?.matcher).toBe(
      Object.values(ClaudeEditToolName).join("|"),
    );
    expect(preToolUse?.hooks[0]).toMatchObject({
      type: HarnessHookTransport.Command,
      async: true,
    });
  });

  test("adds a synchronous snapshot after the http hook on prompt and stop from V7", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V7,
    });

    const [promptHttp, promptSnapshot] =
      hooks[ClaudeHookEventName.UserPromptSubmit] ?? [];
    const [stopHttp, stopSnapshot] = hooks[ClaudeHookEventName.Stop] ?? [];
    expect(promptHttp?.hooks[0]?.type).toBe(HarnessHookTransport.Http);
    expect(stopHttp?.hooks[0]?.type).toBe(HarnessHookTransport.Http);
    expect(promptSnapshot?.hooks).toEqual([
      {
        type: HarnessHookTransport.Command,
        command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" snapshot prompt`,
        timeout: HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
      },
    ]);
    expect(stopSnapshot?.hooks[0]).toMatchObject({
      command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" snapshot stop`,
    });
  });

  test("leaves V6 prompt and stop with their http hook alone", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });

    expect(hooks[ClaudeHookEventName.UserPromptSubmit]).toHaveLength(1);
    expect(hooks[ClaudeHookEventName.Stop]).toHaveLength(1);
  });

  test("adds an async transcript upload to Stop, SubagentStop and SessionEnd from V9", () => {
    for (const disclosureVersion of [
      AssessmentDisclosureVersion.V9,
      AssessmentDisclosureVersion.V10,
    ]) {
      const { hooks } = renderCommittedClaudeSettings({
        apiOrigin: API_ORIGIN,
        repoToken: REPO_TOKEN,
        disclosureVersion,
      });

      const transcriptGroup = {
        hooks: [
          {
            type: HarnessHookTransport.Command,
            command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" transcript`,
            timeout: HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS,
            async: true,
          },
        ],
      };
      const stop = hooks[ClaudeHookEventName.Stop] ?? [];
      expect(stop).toHaveLength(3);
      expect(stop[1]?.hooks[0]).toMatchObject({
        command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" snapshot stop`,
      });
      expect(stop[2]).toEqual(transcriptGroup);
      expect(hooks[ClaudeHookEventName.SubagentStop]?.[1]).toEqual(
        transcriptGroup,
      );
      expect(hooks[ClaudeHookEventName.SessionEnd]?.[1]).toEqual(
        transcriptGroup,
      );
    }
  });

  test("brackets every Bash call with synchronous snapshots from V9, beside the edit matcher", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V9,
    });

    const toSnapshotGroup = (boundary: SnapshotBoundary) => ({
      matcher: HARNESS_SNAPSHOT_TOOL_MATCHER,
      hooks: [
        {
          type: HarnessHookTransport.Command,
          command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" snapshot ${boundary}`,
          timeout: HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
        },
      ],
    });
    const preToolUse = hooks[ClaudeHookEventName.PreToolUse] ?? [];
    expect(preToolUse.map(({ matcher }) => matcher)).toEqual([
      Object.values(ClaudeEditToolName).join("|"),
      HARNESS_SNAPSHOT_TOOL_MATCHER,
      HARNESS_SNAPSHOT_TOOL_MATCHER,
    ]);
    expect(preToolUse[1]?.hooks[0]).toMatchObject({
      type: HarnessHookTransport.Command,
      async: true,
    });
    expect(preToolUse[2]).toEqual(toSnapshotGroup(SnapshotBoundary.ToolPre));
    for (const event of [
      ClaudeHookEventName.PostToolUse,
      ClaudeHookEventName.PostToolUseFailure,
    ]) {
      expect(hooks[event]?.at(-1)).toEqual(
        toSnapshotGroup(SnapshotBoundary.ToolPost),
      );
    }
  });

  test("snapshots no Bash call for V8", () => {
    const { hooks } = renderCommittedClaudeSettings({
      apiOrigin: API_ORIGIN,
      repoToken: REPO_TOKEN,
      disclosureVersion: AssessmentDisclosureVersion.V8,
    });

    expect(JSON.stringify(hooks)).not.toContain(SnapshotBoundary.ToolPre);
    expect(JSON.stringify(hooks)).not.toContain(SnapshotBoundary.ToolPost);
    expect(hooks[ClaudeHookEventName.PreToolUse]).toHaveLength(1);
  });

  test("uploads no transcript for V7 or V8", () => {
    for (const disclosureVersion of [
      AssessmentDisclosureVersion.V7,
      AssessmentDisclosureVersion.V8,
    ]) {
      const { hooks } = renderCommittedClaudeSettings({
        apiOrigin: API_ORIGIN,
        repoToken: REPO_TOKEN,
        disclosureVersion,
      });

      expect(JSON.stringify(hooks)).not.toContain(" transcript");
      expect(hooks[ClaudeHookEventName.SubagentStop]).toHaveLength(1);
      expect(hooks[ClaudeHookEventName.SessionEnd]).toHaveLength(1);
    }
  });
});
