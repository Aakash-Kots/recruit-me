import {
  HARNESS_COMMITTED_SETTINGS_PATH,
  HARNESS_SNAPSHOT_SCRIPT_PATH,
  HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION,
} from "@/lib/constants/harness";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { GitTreeFileMode } from "@/lib/enums/github";
import { renderSnapshotScript } from "@/lib/helpers/harness/render-snapshot-script";
import type { ClaudeSettingsFile } from "@/lib/schemas";
import type {
  ClaudeCaptureSettings,
  HarnessCaptureTreeEntry,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildHarnessCaptureTreeEntriesInput = {
  /** The settings file to commit, already merged with any the template carried. */
  settings: ClaudeCaptureSettings | ClaudeSettingsFile;
  apiOrigin: string;
  repoToken: string;
  disclosureVersion: AssessmentDisclosureVersion;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The settings file and the script it runs land in one commit, so no checkout
// ever has hooks pointing at a script that is not there yet.
/** The files provisioning commits to wire capture into an own-harness repository. */
export function buildHarnessCaptureTreeEntries({
  settings,
  apiOrigin,
  repoToken,
  disclosureVersion,
}: BuildHarnessCaptureTreeEntriesInput): HarnessCaptureTreeEntry[] {
  const settingsEntry: HarnessCaptureTreeEntry = {
    path: HARNESS_COMMITTED_SETTINGS_PATH,
    mode: GitTreeFileMode.File,
    content: `${JSON.stringify(settings, null, 2)}\n`,
  };
  if (disclosureVersion < HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION) {
    return [settingsEntry];
  }
  return [
    settingsEntry,
    {
      path: HARNESS_SNAPSHOT_SCRIPT_PATH,
      mode: GitTreeFileMode.Executable,
      content: renderSnapshotScript({ apiOrigin, repoToken }),
    },
  ];
}
