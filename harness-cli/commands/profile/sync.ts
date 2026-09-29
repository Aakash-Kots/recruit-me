import { homedir } from "node:os";
import { AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { announceProject } from "../../profile/announce-project.ts";
import { chooseProjects } from "../../profile/choose-and-announce.ts";
import { describeScan } from "../../profile/choose-projects.ts";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileConnection,
  readProfileStatus,
} from "../../profile/profile-state.ts";
import { scanTranscripts } from "../../profile/scan-transcripts.ts";
import { uploadIncludedRepositories } from "../../profile/upload-repositories.ts";
import { claudeUserPaths } from "../../runtime/paths.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunProfileSyncInput = {
  /** `--choose`: show the repository checklist again before uploading. */
  choose: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REVOKED_MESSAGE =
  "kismet: this machine was disconnected. Generate a new command on the Agentic profile page.";

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Pending and excluded projects are re-announced as `live`, never `backfill`:
// a backfill would include a pending project the candidate has not kept.
/** Pick up decisions made on the page and upload every included repository's new sessions. */
export async function runProfileSync({ choose }: RunProfileSyncInput): Promise<number> {
  const connection = await readProfileConnection();
  if (connection === null) {
    console.error("kismet: not connected. Run `kismet profile connect <token>` first.");
    return 1;
  }
  if ((await readProfileStatus()).revoked) {
    console.error(REVOKED_MESSAGE);
    return 1;
  }
  if (choose && !process.stdin.isTTY) {
    console.error("kismet: --choose needs a terminal.");
    return 1;
  }

  const homeDir = homedir();
  const scan = await scanTranscripts({ projectsDir: claudeUserPaths().projectsDir, homeDir });
  if (choose) {
    console.log(describeScan(scan));
    await chooseProjects({ connection, scan });
  }
  const projects = await readLocalProjects();
  const undecided = scan.repositories.filter(({ project }) => !projects[project.projectKey]);
  if (undecided.length > 0) {
    console.log(
      `kismet: ${undecided.length} new ${undecided.length === 1 ? "repository" : "repositories"} found; ` +
        "run `kismet profile sync --choose` to choose which to upload.",
    );
  }

  // The checklist has just announced every ticked repository.
  const awaitingDecision = choose ? [] : scan.repositories.filter(({ project }) => {
    const status = projects[project.projectKey]?.status;
    return status === LocalProjectStatus.Pending || status === LocalProjectStatus.Excluded;
  });
  for (const { project } of awaitingDecision) {
    await announceProject({ connection, project, source: AgenticCaptureSessionSource.Live });
  }
  if ((await readProfileStatus()).revoked) {
    console.error(REVOKED_MESSAGE);
    return 1;
  }

  const summary = await uploadIncludedRepositories({
    connection,
    repositories: scan.repositories,
    homeDir,
  });
  if (summary.revoked) {
    console.error(REVOKED_MESSAGE);
    return 1;
  }
  console.log(`kismet: ${pluralize(summary.caughtUpCount, "transcript")} up to date.`);
  if (summary.failed) {
    console.error("kismet: some uploads failed; run `kismet profile sync` again to resume.");
    return 1;
  }
  return 0;
}
