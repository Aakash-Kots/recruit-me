import {
  HARNESS_CLAUDE_HOOK_EVENTS,
  HARNESS_COMMITTED_SETTINGS_MARKER,
  HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
  HARNESS_SNAPSHOT_SCRIPT_PATH,
  HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION,
} from "@/lib/constants/harness";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeHookEventName,
  HarnessHookTransport,
  HarnessRouteSegment,
  SnapshotBoundary,
} from "@/lib/enums/harness";
import { buildClaudeCaptureSettings } from "@/lib/helpers/harness/build-claude-capture-settings";
import type {
  ClaudeCaptureSettings,
  ClaudeHookMatcherGroup,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderCommittedClaudeSettingsInput = {
  /** The public origin the hooks post to, from WORKBENCH_API_PUBLIC_URL. */
  apiOrigin: string;
  /** The assessment's repo-purpose token, baked into every hook. */
  repoToken: string;
  /** The disclosure the candidate accepted; only events it covers are registered. */
  disclosureVersion: AssessmentDisclosureVersion;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Synchronous, unlike every other capture hook, so the tree is taken exactly at
// the turn edge; run through sh so a checkout that drops the exec bit still works.
function toSnapshotGroup(boundary: SnapshotBoundary): ClaudeHookMatcherGroup {
  return {
    hooks: [
      {
        type: HarnessHookTransport.Command,
        command: `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}" snapshot ${boundary}`,
        timeout: HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
      },
    ],
  };
}

// /////////////////////////////////////////////
/* Renderer */
// /////////////////////////////////////////////

// `disableAllHooks: false` at project level overrides a `true` in the candidate's
// user settings; the marker comment tells a replay the file is already ours.
/** Render the capture settings provisioning commits into an own-harness repository. */
export function renderCommittedClaudeSettings({
  apiOrigin,
  repoToken,
  disclosureVersion,
}: RenderCommittedClaudeSettingsInput): ClaudeCaptureSettings {
  const registrations = HARNESS_CLAUDE_HOOK_EVENTS.filter(
    (registration) => registration.sinceDisclosureVersion <= disclosureVersion,
  );
  const capture = buildClaudeCaptureSettings({
    registrations,
    transport: HarnessHookTransport.Http,
    hookUrl: `${apiOrigin}/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}`,
    bearerToken: repoToken,
  });
  const hooks =
    disclosureVersion < HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION
      ? capture.hooks
      : {
          ...capture.hooks,
          [ClaudeHookEventName.UserPromptSubmit]: [
            ...(capture.hooks[ClaudeHookEventName.UserPromptSubmit] ?? []),
            toSnapshotGroup(SnapshotBoundary.Prompt),
          ],
          [ClaudeHookEventName.Stop]: [
            ...(capture.hooks[ClaudeHookEventName.Stop] ?? []),
            toSnapshotGroup(SnapshotBoundary.Stop),
          ],
        };
  return {
    $comment: HARNESS_COMMITTED_SETTINGS_MARKER,
    disableAllHooks: false,
    ...capture,
    hooks,
  };
}
