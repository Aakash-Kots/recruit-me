import {
  HARNESS_CLAUDE_HOOK_EVENTS,
  HARNESS_COMMITTED_SETTINGS_MARKER,
} from "@/lib/constants/harness";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { HarnessHookTransport, HarnessRouteSegment } from "@/lib/enums/harness";
import { buildClaudeCaptureSettings } from "@/lib/helpers/harness/build-claude-capture-settings";
import type { ClaudeCaptureSettings } from "@/lib/types/harness";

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
  return {
    $comment: HARNESS_COMMITTED_SETTINGS_MARKER,
    disableAllHooks: false,
    ...buildClaudeCaptureSettings({
      registrations,
      transport: HarnessHookTransport.Http,
      hookUrl: `${apiOrigin}/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}`,
      bearerToken: repoToken,
    }),
  };
}
