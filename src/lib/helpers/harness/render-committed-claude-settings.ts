import { CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS } from "@/lib/constants/capture";
import {
  HARNESS_CLAUDE_HOOK_EVENTS,
  HARNESS_COMMITTED_SETTINGS_MARKER,
  HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
  HARNESS_SNAPSHOT_SCRIPT_PATH,
  HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION,
  HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS,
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

type ScriptGroupAddition = {
  event: ClaudeHookEventName;
  group: ClaudeHookMatcherGroup;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Run through sh so a checkout that drops the exec bit still works.
const SCRIPT_COMMAND = `sh "$CLAUDE_PROJECT_DIR/${HARNESS_SNAPSHOT_SCRIPT_PATH}"`;

// Async, so the upload never delays the candidate; SessionEnd flushes whatever a
// lagging transcript write left for the next run.
const TRANSCRIPT_GROUP: ClaudeHookMatcherGroup = {
  hooks: [
    {
      type: HarnessHookTransport.Command,
      command: `${SCRIPT_COMMAND} transcript`,
      timeout: HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS,
      async: true,
    },
  ],
};

const TRANSCRIPT_EVENTS = [
  ClaudeHookEventName.Stop,
  ClaudeHookEventName.SubagentStop,
  ClaudeHookEventName.SessionEnd,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Synchronous, unlike every other capture hook, so the tree is taken exactly at
// the turn edge.
function toSnapshotGroup(boundary: SnapshotBoundary): ClaudeHookMatcherGroup {
  return {
    hooks: [
      {
        type: HarnessHookTransport.Command,
        command: `${SCRIPT_COMMAND} snapshot ${boundary}`,
        timeout: HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS,
      },
    ],
  };
}

function toScriptGroupAdditions(
  disclosureVersion: AssessmentDisclosureVersion,
): ScriptGroupAddition[] {
  const snapshots =
    disclosureVersion < HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION
      ? []
      : [
          {
            event: ClaudeHookEventName.UserPromptSubmit,
            group: toSnapshotGroup(SnapshotBoundary.Prompt),
          },
          {
            event: ClaudeHookEventName.Stop,
            group: toSnapshotGroup(SnapshotBoundary.Stop),
          },
        ];
  const transcripts = CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS.includes(
    disclosureVersion,
  )
    ? TRANSCRIPT_EVENTS.map((event) => ({ event, group: TRANSCRIPT_GROUP }))
    : [];
  return [...snapshots, ...transcripts];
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
  const hooks = toScriptGroupAdditions(disclosureVersion).reduce<
    ClaudeCaptureSettings["hooks"]
  >(
    (merged, { event, group }) => ({
      ...merged,
      [event]: [...(merged[event] ?? []), group],
    }),
    capture.hooks,
  );
  return {
    $comment: HARNESS_COMMITTED_SETTINGS_MARKER,
    disableAllHooks: false,
    ...capture,
    hooks,
  };
}
